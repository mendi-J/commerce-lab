import "server-only";
import type { AuthTokenType } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { sendEmail } from "@/lib/email";
import { AppError, conflict, unauthorized, unprocessable, validationError } from "@/lib/errors";
import { numericCode } from "@/lib/ids";
import { audit, auditAsync } from "@/lib/audit";
import { emailSchema, nameSchema, parse, passwordSchema, phoneSchema } from "@/lib/validation";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { hashToken, newToken } from "@/lib/auth/tokens";
import { createSession, revokeAllSessions } from "@/lib/auth/session";
import { notify } from "./notifications";

type Meta = { ip?: string | null; userAgent?: string | null };

const CODE_TTL_MIN = 15;
const RESET_TTL_MIN = 30;
const MAX_CODE_ATTEMPTS = 5;
const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MIN = 15;

export const registerSchema = z
  .object({
    firstName: nameSchema("First name"),
    lastName: nameSchema("Last name"),
    email: emailSchema,
    phone: phoneSchema,
    password: passwordSchema,
    confirmPassword: z.string({ error: "Confirm your password" }).min(1, "Confirm your password"),
    acceptTerms: z.literal(true, { error: "You must accept the terms and conditions" }),
  })
  .refine((d) => d.password === d.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" });

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required").max(128),
  rememberMe: z.boolean().optional().default(false),
});

let dummyHashPromise: Promise<string> | null = null;
const dummyHash = () => (dummyHashPromise ??= hashPassword("timing-equaliser-not-a-real-password"));

/** One-time codes are hashed together with the user and purpose so equal codes never collide. */
const codeHash = (userId: string, type: AuthTokenType, code: string) => hashToken(`${userId}:${type}:${code}`);

async function issueCode(userId: string, type: AuthTokenType, meta: Record<string, unknown> = {}) {
  await prisma.authToken.updateMany({ where: { userId, type, usedAt: null }, data: { usedAt: new Date() } });
  let code = numericCode(6);
  // Extremely unlikely collision with an old code: regenerate.
  for (let i = 0; i < 3; i++) {
    const exists = await prisma.authToken.findUnique({ where: { tokenHash: codeHash(userId, type, code) } });
    if (!exists) break;
    code = numericCode(6);
  }
  await prisma.authToken.create({
    data: {
      userId,
      type,
      tokenHash: codeHash(userId, type, code),
      meta: meta as object,
      expiresAt: new Date(Date.now() + CODE_TTL_MIN * 60_000),
    },
  });
  return code;
}

async function consumeCode(userId: string, type: AuthTokenType, code: string) {
  const active = await prisma.authToken.findFirst({
    where: { userId, type, usedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!active || active.expiresAt.getTime() < Date.now()) {
    throw unprocessable("This code has expired. Request a new one.", "CODE_EXPIRED");
  }
  if (active.attempts >= MAX_CODE_ATTEMPTS) {
    throw unprocessable("Too many incorrect attempts. Request a new code.", "CODE_LOCKED");
  }
  if (active.tokenHash !== codeHash(userId, type, code.trim())) {
    await prisma.authToken.update({ where: { id: active.id }, data: { attempts: { increment: 1 } } });
    throw validationError({ code: "Incorrect code" }, "The code you entered is incorrect");
  }
  await prisma.authToken.update({ where: { id: active.id }, data: { usedAt: new Date() } });
  return active;
}

/** In development/demo deployments the code is echoed back so flows can be exercised without email. */
const devEcho = (code: string) => (env.devMailboxEnabled ? { devCode: code } : {});

export async function sendEmailVerification(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.emailVerifiedAt) return { alreadyVerified: true };
  const code = await issueCode(userId, "EMAIL_VERIFY");
  await sendEmail({
    to: user.email,
    subject: "Verify your CommerceLab email",
    body: `Hi ${user.firstName},\n\nYour verification code is ${code}. It expires in ${CODE_TTL_MIN} minutes.\n\nOr open ${env.appUrl}/verify-email?code=${code}`,
    template: "auth.verify_email",
  });
  return { sent: true, ...devEcho(code) };
}

export async function register(input: unknown, meta: Meta) {
  const data = parse(registerSchema, input);
  const existing = await prisma.user.findUnique({ where: { email: data.email } });
  if (existing) {
    auditAsync({ actor: null, action: "auth.register", entityType: "User", result: "FAILURE", metadata: { reason: "duplicate_email" }, ...meta });
    throw new AppError(409, "EMAIL_TAKEN", "An account with this email already exists", {
      fields: { email: "An account with this email already exists. Try signing in instead." },
    });
  }
  const role = await prisma.role.findUniqueOrThrow({ where: { name: "CUSTOMER" } });
  const user = await prisma.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: {
        email: data.email,
        passwordHash: await hashPassword(data.password),
        firstName: data.firstName,
        lastName: data.lastName,
        phone: data.phone,
        roleId: role.id,
        termsAcceptedAt: new Date(),
        profile: { create: { onboardingStep: 2 } },
        wallet: { create: {} },
      },
    });
    await audit({ actor: { id: u.id, role: "CUSTOMER" }, action: "auth.register", entityType: "User", entityId: u.id, ...meta }, tx);
    return u;
  });
  await notify({
    userId: user.id,
    type: "REGISTRATION",
    title: "Welcome to CommerceLab",
    body: "Your account has been created. Verify your email to finish setting up.",
    link: "/onboarding",
  });
  const verification = await sendEmailVerification(user.id);
  const { token, session } = await createSession({ userId: user.id, rememberMe: false, ...meta });
  return { user, token, session, verification };
}

export async function verifyEmail(userId: string, code: string, meta: Meta) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { profile: true } });
  if (user.emailVerifiedAt) return { verified: true };
  await consumeCode(userId, "EMAIL_VERIFY", code);
  await prisma.user.update({
    where: { id: userId },
    data: {
      emailVerifiedAt: new Date(),
      profile: user.profile && user.profile.onboardingStep <= 2 ? { update: { onboardingStep: 3 } } : undefined,
    },
  });
  auditAsync({ actor: { id: userId, role: "CUSTOMER" }, action: "auth.verify_email", entityType: "User", entityId: userId, ...meta });
  await notify({ userId, type: "EMAIL_VERIFIED", title: "Email verified", body: "Thanks for confirming your email address." });
  return { verified: true };
}

export async function login(input: unknown, meta: Meta, opts: { staffOnly?: boolean } = {}) {
  const data = parse(loginSchema, input);
  const user = await prisma.user.findUnique({ where: { email: data.email }, include: { role: true } });
  const fail = (reason: string) =>
    auditAsync({
      actor: user ? { id: user.id, role: user.role.name } : null,
      action: "auth.login",
      entityType: "User",
      entityId: user?.id,
      result: "FAILURE",
      metadata: { reason, email: user ? undefined : data.email },
      ...meta,
    });

  if (!user) {
    // Equalise timing with the password check so account existence can't be probed.
    await verifyPassword(data.password, await dummyHash());
    fail("unknown_email");
    throw unauthorized("Invalid email or password");
  }
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    fail("locked");
    const mins = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
    throw new AppError(423, "ACCOUNT_LOCKED", `Too many failed attempts. Try again in ${mins} minute${mins === 1 ? "" : "s"}.`);
  }
  const ok = await verifyPassword(data.password, user.passwordHash);
  if (!ok) {
    const failed = user.failedLoginCount + 1;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: failed >= MAX_FAILED_LOGINS ? 0 : failed,
        lockedUntil: failed >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCKOUT_MIN * 60_000) : undefined,
      },
    });
    fail("bad_password");
    throw unauthorized("Invalid email or password");
  }
  if (user.status === "DEACTIVATED" || user.status === "SUSPENDED") {
    fail(`status_${user.status.toLowerCase()}`);
    throw new AppError(403, "ACCOUNT_DISABLED", "This account is not active. Contact support for help.");
  }
  if (opts.staffOnly && user.role.name === "CUSTOMER") {
    fail("not_staff");
    throw new AppError(403, "NOT_STAFF", "This sign-in is for administrators and support agents only");
  }
  await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
  });
  const { token, session } = await createSession({ userId: user.id, rememberMe: data.rememberMe, ...meta });
  auditAsync({ actor: { id: user.id, role: user.role.name }, action: "auth.login", entityType: "User", entityId: user.id, metadata: { rememberMe: data.rememberMe }, ...meta });
  await notify({
    userId: user.id,
    type: "LOGIN_SECURITY",
    title: "New sign-in to your account",
    body: `A new sign-in was recorded${meta.userAgent ? ` from ${summariseAgent(meta.userAgent)}` : ""}. If this wasn't you, reset your password.`,
    link: "/account/activity",
  });
  return { user, token, session };
}

function summariseAgent(ua: string) {
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "a browser";
  const os = /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

export async function logout(sessionId: string, actor: { id: string; role: string }, meta: Meta) {
  await prisma.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
  auditAsync({ actor, action: "auth.logout", entityType: "Session", entityId: sessionId, ...meta });
}

export async function forgotPassword(input: unknown, meta: Meta) {
  const { email } = parse(z.object({ email: emailSchema }), input);
  const user = await prisma.user.findUnique({ where: { email } });
  // Same response either way so the endpoint can't be used to discover accounts.
  const response: { sent: true; devResetUrl?: string } = { sent: true };
  if (!user) return response;
  await prisma.authToken.updateMany({ where: { userId: user.id, type: "PASSWORD_RESET", usedAt: null }, data: { usedAt: new Date() } });
  const token = newToken();
  await prisma.authToken.create({
    data: { userId: user.id, type: "PASSWORD_RESET", tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_TTL_MIN * 60_000) },
  });
  const url = `${env.appUrl}/reset-password?token=${token}`;
  await sendEmail({
    to: user.email,
    subject: "Reset your CommerceLab password",
    body: `Hi ${user.firstName},\n\nUse this link to reset your password (valid for ${RESET_TTL_MIN} minutes):\n${url}\n\nIf you didn't ask for this, you can ignore this email.`,
    template: "auth.password_reset",
  });
  auditAsync({ actor: { id: user.id, role: "CUSTOMER" }, action: "auth.password_reset_requested", entityType: "User", entityId: user.id, ...meta });
  if (env.devMailboxEnabled) response.devResetUrl = `/reset-password?token=${token}`;
  return response;
}

export async function resetPassword(input: unknown, meta: Meta) {
  const data = parse(
    z
      .object({ token: z.string().min(10, "Reset link is invalid"), password: passwordSchema, confirmPassword: z.string() })
      .refine((d) => d.password === d.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" }),
    input,
  );
  const record = await prisma.authToken.findUnique({ where: { tokenHash: hashToken(data.token) }, include: { user: { include: { role: true } } } });
  if (!record || record.type !== "PASSWORD_RESET" || record.usedAt || record.expiresAt.getTime() < Date.now()) {
    throw unprocessable("This reset link is invalid or has expired. Request a new one.", "RESET_TOKEN_INVALID");
  }
  await prisma.$transaction([
    prisma.user.update({
      where: { id: record.userId },
      data: { passwordHash: await hashPassword(data.password), failedLoginCount: 0, lockedUntil: null },
    }),
    prisma.authToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
  ]);
  await revokeAllSessions(record.userId);
  auditAsync({ actor: { id: record.userId, role: record.user.role.name }, action: "auth.password_reset", entityType: "User", entityId: record.userId, ...meta });
  await notify({ userId: record.userId, type: "LOGIN_SECURITY", title: "Your password was reset", body: "Your password was changed and all devices were signed out." });
  return { reset: true };
}

export async function changePassword(userId: string, sessionId: string, input: unknown, meta: Meta) {
  const data = parse(
    z
      .object({ currentPassword: z.string().min(1, "Enter your current password"), newPassword: passwordSchema, confirmPassword: z.string() })
      .refine((d) => d.newPassword === d.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" })
      .refine((d) => d.newPassword !== d.currentPassword, { path: ["newPassword"], message: "Choose a password you haven't used here" }),
    input,
  );
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { role: true } });
  if (!(await verifyPassword(data.currentPassword, user.passwordHash))) {
    throw validationError({ currentPassword: "Current password is incorrect" }, "Current password is incorrect");
  }
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(data.newPassword) } });
  await revokeAllSessions(userId, sessionId);
  auditAsync({ actor: { id: userId, role: user.role.name }, action: "account.password_changed", entityType: "User", entityId: userId, ...meta });
  await notify({ userId, type: "LOGIN_SECURITY", title: "Password changed", body: "Your password was changed. Other devices have been signed out." });
  return { changed: true };
}

export async function sendPhoneVerification(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.phone) throw unprocessable("Add a phone number first", "PHONE_MISSING");
  const code = await issueCode(userId, "PHONE_VERIFY", { phone: user.phone });
  // SMS simulation: delivered to the development mailbox.
  await sendEmail({ to: user.phone, subject: "SMS: CommerceLab verification code", body: `Your CommerceLab code is ${code}`, template: "sms.verify_phone" });
  return { sent: true, phone: user.phone, ...devEcho(code) };
}

export async function verifyPhone(userId: string, code: string) {
  await consumeCode(userId, "PHONE_VERIFY", code);
  await prisma.user.update({ where: { id: userId }, data: { phoneVerifiedAt: new Date() } });
  return { verified: true };
}

export async function requestEmailChange(userId: string, input: unknown) {
  const data = parse(z.object({ newEmail: emailSchema, password: z.string().min(1, "Enter your password") }), input);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await verifyPassword(data.password, user.passwordHash))) throw validationError({ password: "Password is incorrect" });
  if (data.newEmail === user.email) throw validationError({ newEmail: "This is already your email address" });
  if (await prisma.user.findUnique({ where: { email: data.newEmail } })) {
    throw conflict("That email is already in use", "EMAIL_TAKEN", { fields: { newEmail: "That email is already in use" } });
  }
  const code = await issueCode(userId, "EMAIL_CHANGE", { newEmail: data.newEmail });
  await sendEmail({ to: data.newEmail, subject: "Confirm your new email", body: `Your confirmation code is ${code}.`, template: "auth.email_change" });
  return { sent: true, ...devEcho(code) };
}

export async function confirmEmailChange(userId: string, code: string, meta: Meta) {
  const token = await consumeCode(userId, "EMAIL_CHANGE", code);
  const newEmail = (token.meta as { newEmail?: string }).newEmail;
  if (!newEmail) throw unprocessable("Email change request is invalid");
  if (await prisma.user.findUnique({ where: { email: newEmail } })) throw conflict("That email is already in use", "EMAIL_TAKEN");
  const old = await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { role: true } });
  await prisma.user.update({ where: { id: userId }, data: { email: newEmail, emailVerifiedAt: new Date() } });
  auditAsync({ actor: { id: userId, role: old.role.name }, action: "account.email_changed", entityType: "User", entityId: userId, metadata: { from: old.email, to: newEmail }, ...meta });
  await notify({ userId, type: "PROFILE_UPDATED", title: "Email address updated", body: `Your sign-in email is now ${newEmail}.` });
  return { email: newEmail };
}
