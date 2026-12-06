import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { badRequest, notFound, unprocessable, validationError } from "@/lib/errors";
import { audit, auditAsync } from "@/lib/audit";
import { nameSchema, parse, phoneSchema } from "@/lib/validation";
import { revokeAllSessions } from "@/lib/auth/session";
import { notify, resolvePrefs, NOTIFICATION_CATEGORIES } from "./notifications";
import { sendPhoneVerification, verifyPhone } from "./auth";

type Actor = { id: string; role: string };
type Meta = { ip?: string | null; userAgent?: string | null };

// ───────────── Profile ─────────────

export async function getAccount(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { profile: true, role: true, wallet: true, addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] } },
  });
  const { passwordHash: _ph, failedLoginCount: _f, lockedUntil: _l, ...safe } = user;
  void _ph; void _f; void _l;
  return { ...safe, notificationPrefs: resolvePrefs(user.profile?.notificationPrefs) };
}

export const profileSchema = z.object({
  firstName: nameSchema("First name"),
  lastName: nameSchema("Last name"),
  dateOfBirth: z
    .string()
    .optional()
    .nullable()
    .refine((v) => !v || (!Number.isNaN(Date.parse(v)) && Date.parse(v) < Date.now() - 13 * 365 * 86400_000), "You must be at least 13 years old"),
  gender: z.enum(["female", "male", "non_binary", "prefer_not_to_say"]).optional().nullable(),
  bio: z.string().trim().max(280, "Keep your bio under 280 characters").optional().nullable(),
});

export async function updateProfile(actor: Actor, input: unknown, meta: Meta) {
  const data = parse(profileSchema, input);
  await prisma.user.update({
    where: { id: actor.id },
    data: {
      firstName: data.firstName,
      lastName: data.lastName,
      profile: {
        upsert: {
          create: { dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null, gender: data.gender ?? null, bio: data.bio ?? null },
          update: { dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null, gender: data.gender ?? null, bio: data.bio ?? null },
        },
      },
    },
  });
  auditAsync({ actor, action: "account.profile_updated", entityType: "User", entityId: actor.id, metadata: { fields: Object.keys(data) }, ...meta });
  await notify({ userId: actor.id, type: "PROFILE_UPDATED", title: "Profile updated", body: "Your personal information was updated.", link: "/account/profile" });
  return getAccount(actor.id);
}

export async function updatePhone(actor: Actor, input: unknown, meta: Meta) {
  const { phone } = parse(z.object({ phone: phoneSchema }), input);
  await prisma.user.update({ where: { id: actor.id }, data: { phone, phoneVerifiedAt: null } });
  auditAsync({ actor, action: "account.phone_updated", entityType: "User", entityId: actor.id, ...meta });
  return sendPhoneVerification(actor.id);
}

const AVATAR_MAX_BYTES = 400 * 1024;
const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

/** Avatars are small images stored as data URLs so no object storage is required. */
export async function updateAvatar(actor: Actor, file: File | null, meta: Meta) {
  if (!file) {
    await prisma.userProfile.update({ where: { userId: actor.id }, data: { avatarUrl: null } });
    return { avatarUrl: null };
  }
  if (!AVATAR_TYPES.includes(file.type)) throw validationError({ avatar: "Use a PNG, JPEG, WebP or GIF image" });
  if (file.size > AVATAR_MAX_BYTES) throw validationError({ avatar: "Image must be 400 KB or smaller" });
  const buf = Buffer.from(await file.arrayBuffer());
  const avatarUrl = `data:${file.type};base64,${buf.toString("base64")}`;
  await prisma.userProfile.upsert({ where: { userId: actor.id }, create: { userId: actor.id, avatarUrl }, update: { avatarUrl } });
  auditAsync({ actor, action: "account.avatar_updated", entityType: "User", entityId: actor.id, ...meta });
  return { avatarUrl };
}

export async function updateNotificationPrefs(actor: Actor, input: unknown) {
  const shape = Object.fromEntries(
    NOTIFICATION_CATEGORIES.map((c) => [c.key, z.object({ inApp: z.boolean(), email: z.boolean() }).optional()]),
  );
  const data = parse(z.object(shape), input);
  const merged = resolvePrefs(data);
  await prisma.userProfile.upsert({
    where: { userId: actor.id },
    create: { userId: actor.id, notificationPrefs: merged },
    update: { notificationPrefs: merged },
  });
  return merged;
}

export async function listActivity(userId: string, opts: { page: number; pageSize: number }) {
  const [items, total, sessions] = await Promise.all([
    prisma.auditLog.findMany({
      where: { actorId: userId },
      orderBy: { createdAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
      select: { id: true, action: true, entityType: true, entityId: true, result: true, ipAddress: true, userAgent: true, createdAt: true, metadata: true },
    }),
    prisma.auditLog.count({ where: { actorId: userId } }),
    prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: "desc" },
      select: { id: true, userAgent: true, ipAddress: true, createdAt: true, lastSeenAt: true, expiresAt: true, rememberMe: true },
    }),
  ]);
  return { items, total, page: opts.page, pageSize: opts.pageSize, sessions };
}

export async function requestDeactivation(actor: Actor, input: unknown, meta: Meta) {
  const { reason } = parse(z.object({ reason: z.string().trim().min(3, "Tell us why you're leaving").max(500) }), input);
  const openOrders = await prisma.order.count({
    where: { userId: actor.id, status: { in: ["CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH", "SHIPPED", "OUT_FOR_DELIVERY"] } },
  });
  if (openOrders > 0) throw unprocessable("You have orders in progress. You can deactivate once they're delivered or cancelled.", "OPEN_ORDERS");
  await prisma.user.update({ where: { id: actor.id }, data: { status: "DEACTIVATION_REQUESTED" } });
  auditAsync({ actor, action: "account.deactivation_requested", entityType: "User", entityId: actor.id, metadata: { reason }, ...meta });
  return { status: "DEACTIVATION_REQUESTED" };
}

export async function cancelDeactivation(actor: Actor) {
  await prisma.user.updateMany({ where: { id: actor.id, status: "DEACTIVATION_REQUESTED" }, data: { status: "ACTIVE" } });
  return { status: "ACTIVE" };
}

/** Admin action: approve or reject a deactivation, or suspend/reactivate a user. */
export async function setUserStatus(actor: Actor, userId: string, status: "ACTIVE" | "DEACTIVATED" | "SUSPENDED", meta: Meta) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { role: true } });
  if (!user) throw notFound("User");
  if (user.id === actor.id) throw badRequest("You cannot change your own account status");
  await prisma.user.update({ where: { id: userId }, data: { status } });
  if (status !== "ACTIVE") await revokeAllSessions(userId);
  await audit({ actor, action: "admin.user_status_changed", entityType: "User", entityId: userId, metadata: { from: user.status, to: status }, ...meta });
  return { id: userId, status };
}

// ───────────── Addresses ─────────────

export const NIGERIAN_STATES = [
  "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno", "Cross River", "Delta",
  "Ebonyi", "Edo", "Ekiti", "Enugu", "FCT", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi",
  "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto",
  "Taraba", "Yobe", "Zamfara",
];

export const addressSchema = z.object({
  recipientName: z.string().trim().min(2, "Recipient name is required").max(100),
  phone: phoneSchema,
  street: z.string().trim().min(5, "Enter the full street address").max(200),
  city: z.string().trim().min(2, "City is required").max(80),
  state: z.string().refine((s) => NIGERIAN_STATES.includes(s), "Select a state"),
  country: z.literal("Nigeria", { error: "We currently deliver within Nigeria only" }).default("Nigeria"),
  postalCode: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine((v) => !v || /^\d{6}$/.test(v), "Postal code must be 6 digits"),
  addressType: z.enum(["HOME", "WORK", "OTHER"]).default("HOME"),
  isDefault: z.boolean().optional().default(false),
});

export const listAddresses = (userId: string) =>
  prisma.address.findMany({ where: { userId }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] });

export async function createAddress(actor: Actor, input: unknown) {
  const data = parse(addressSchema, input);
  return prisma.$transaction(async (tx) => {
    const count = await tx.address.count({ where: { userId: actor.id } });
    if (count >= 10) throw unprocessable("You can save up to 10 addresses", "ADDRESS_LIMIT");
    const isDefault = data.isDefault || count === 0;
    if (isDefault) await tx.address.updateMany({ where: { userId: actor.id }, data: { isDefault: false } });
    return tx.address.create({ data: { ...data, postalCode: data.postalCode || null, isDefault, userId: actor.id } });
  });
}

export async function updateAddress(actor: Actor, id: string, input: unknown) {
  const data = parse(addressSchema, input);
  return prisma.$transaction(async (tx) => {
    const existing = await tx.address.findFirst({ where: { id, userId: actor.id } });
    if (!existing) throw notFound("Address");
    if (data.isDefault) await tx.address.updateMany({ where: { userId: actor.id }, data: { isDefault: false } });
    return tx.address.update({
      where: { id },
      data: { ...data, postalCode: data.postalCode || null, isDefault: data.isDefault || existing.isDefault },
    });
  });
}

export async function setDefaultAddress(actor: Actor, id: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.address.findFirst({ where: { id, userId: actor.id } });
    if (!existing) throw notFound("Address");
    await tx.address.updateMany({ where: { userId: actor.id }, data: { isDefault: false } });
    return tx.address.update({ where: { id }, data: { isDefault: true } });
  });
}

export async function deleteAddress(actor: Actor, id: string) {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.address.findFirst({ where: { id, userId: actor.id } });
    if (!existing) throw notFound("Address");
    await tx.address.delete({ where: { id } });
    if (existing.isDefault) {
      const next = await tx.address.findFirst({ where: { userId: actor.id }, orderBy: { createdAt: "asc" } });
      if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
    }
  });
  return { deleted: true };
}

// ───────────── Onboarding ─────────────

export const ONBOARDING_STEPS = [
  { step: 1, key: "account", title: "Create account", skippable: false },
  { step: 2, key: "verify_email", title: "Verify email", skippable: false },
  { step: 3, key: "personal_info", title: "Personal information", skippable: false },
  { step: 4, key: "verify_phone", title: "Verify phone", skippable: true },
  { step: 5, key: "shopping_preferences", title: "Shopping preferences", skippable: true },
  { step: 6, key: "categories", title: "Favourite categories", skippable: true },
  { step: 7, key: "address", title: "Delivery address", skippable: true },
  { step: 8, key: "notifications", title: "Notifications", skippable: true },
  { step: 9, key: "complete", title: "All set", skippable: false },
] as const;

export const shoppingPrefsSchema = z.object({
  budget: z.enum(["under_50k", "50k_200k", "200k_500k", "over_500k"], { error: "Choose a typical budget" }),
  frequency: z.enum(["weekly", "monthly", "occasionally"], { error: "Choose how often you shop" }),
  interests: z.array(z.enum(["deals", "new_arrivals", "premium_brands", "eco_friendly", "fast_delivery"])).max(5).default([]),
});

export async function getOnboarding(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { profile: true, addresses: true } });
  const profile = user.profile ?? (await prisma.userProfile.create({ data: { userId, onboardingStep: user.emailVerifiedAt ? 3 : 2 } }));
  // If email was verified elsewhere, never leave the user stuck on step 2.
  const step = profile.onboardingStep === 2 && user.emailVerifiedAt ? 3 : profile.onboardingStep;
  return {
    step,
    completed: !!profile.onboardingCompletedAt,
    skipped: profile.onboardingSkipped,
    steps: ONBOARDING_STEPS,
    data: {
      email: user.email,
      emailVerified: !!user.emailVerifiedAt,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      phoneVerified: !!user.phoneVerifiedAt,
      dateOfBirth: profile.dateOfBirth,
      gender: profile.gender,
      shoppingPreferences: profile.shoppingPreferences,
      preferredCategoryIds: profile.preferredCategoryIds,
      notificationPrefs: resolvePrefs(profile.notificationPrefs),
      addresses: user.addresses,
    },
  };
}

async function advance(userId: string, completedStep: number, extra: { skipped?: string } = {}) {
  const profile = await prisma.userProfile.findUniqueOrThrow({ where: { userId } });
  const nextStep = Math.max(profile.onboardingStep, completedStep + 1);
  const skipped = extra.skipped
    ? Array.from(new Set([...profile.onboardingSkipped, extra.skipped]))
    : profile.onboardingSkipped.filter((s) => s !== ONBOARDING_STEPS[completedStep - 1]?.key);
  await prisma.userProfile.update({
    where: { userId },
    data: { onboardingStep: Math.min(nextStep, 9), onboardingSkipped: skipped },
  });
}

/** Saves a step's data and moves the user forward. Progress persists so onboarding can resume later. */
export async function submitOnboardingStep(actor: Actor, step: number, input: unknown, meta: Meta) {
  const state = await getOnboarding(actor.id);
  if (state.completed && step !== 9) throw unprocessable("Onboarding is already complete", "ONBOARDING_COMPLETE");
  if (step < 2 || step > 9) throw badRequest("Unknown onboarding step");
  if (step > state.step) throw unprocessable("Complete the earlier steps first", "STEP_OUT_OF_ORDER");
  if (step >= 3 && !state.data.emailVerified) throw unprocessable("Verify your email first", "EMAIL_NOT_VERIFIED");

  switch (step) {
    case 2: {
      const { code } = parse(z.object({ code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code") }), input);
      const { verifyEmail } = await import("./auth");
      await verifyEmail(actor.id, code, meta);
      break;
    }
    case 3: {
      const data = parse(profileSchema.extend({ phone: phoneSchema }), input);
      const current = await prisma.user.findUniqueOrThrow({ where: { id: actor.id } });
      await prisma.user.update({
        where: { id: actor.id },
        data: {
          firstName: data.firstName,
          lastName: data.lastName,
          phone: data.phone,
          phoneVerifiedAt: data.phone === current.phone ? current.phoneVerifiedAt : null,
          profile: { update: { dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null, gender: data.gender ?? null } },
        },
      });
      break;
    }
    case 4: {
      const { action, code } = parse(z.object({ action: z.enum(["send", "verify", "continue"]), code: z.string().optional() }), input);
      if (action === "continue") {
        // Already verified (e.g. earlier from the profile page): advance without a new code.
        const u = await prisma.user.findUniqueOrThrow({ where: { id: actor.id }, select: { phoneVerifiedAt: true } });
        if (!u.phoneVerifiedAt) throw validationError({ code: "Verify your phone number first" });
        break;
      }
      if (action === "send") return { ...(await sendPhoneVerification(actor.id)), state: await getOnboarding(actor.id) };
      if (!code || !/^\d{6}$/.test(code)) throw validationError({ code: "Enter the 6-digit code" });
      await verifyPhone(actor.id, code);
      break;
    }
    case 5: {
      const prefs = parse(shoppingPrefsSchema, input);
      await prisma.userProfile.update({ where: { userId: actor.id }, data: { shoppingPreferences: prefs } });
      break;
    }
    case 6: {
      const { categoryIds } = parse(z.object({ categoryIds: z.array(z.string()).min(1, "Pick at least one category").max(9) }), input);
      const valid = await prisma.category.count({ where: { id: { in: categoryIds }, isActive: true } });
      if (valid !== categoryIds.length) throw validationError({ categoryIds: "One or more categories are unavailable" });
      await prisma.userProfile.update({ where: { userId: actor.id }, data: { preferredCategoryIds: categoryIds } });
      break;
    }
    case 7: {
      const existing = await prisma.address.count({ where: { userId: actor.id } });
      const body = (input ?? {}) as { useExisting?: boolean };
      if (!(body.useExisting && existing > 0)) await createAddress(actor, { ...(input as object), isDefault: true });
      break;
    }
    case 8: {
      await updateNotificationPrefs(actor, input);
      break;
    }
    case 9: {
      if (!state.completed) {
        await prisma.userProfile.update({ where: { userId: actor.id }, data: { onboardingCompletedAt: new Date(), onboardingStep: 9 } });
        auditAsync({ actor, action: "onboarding.completed", entityType: "User", entityId: actor.id, metadata: { skipped: state.skipped }, ...meta });
      }
      return getOnboarding(actor.id);
    }
  }
  await advance(actor.id, step);
  auditAsync({ actor, action: "onboarding.step_completed", entityType: "User", entityId: actor.id, metadata: { step, key: ONBOARDING_STEPS[step - 1].key }, ...meta });
  return getOnboarding(actor.id);
}

export async function skipOnboardingStep(actor: Actor, step: number, meta: Meta) {
  const def = ONBOARDING_STEPS[step - 1];
  if (!def || !def.skippable) throw unprocessable("This step can't be skipped", "STEP_NOT_SKIPPABLE");
  const state = await getOnboarding(actor.id);
  if (step > state.step) throw unprocessable("Complete the earlier steps first", "STEP_OUT_OF_ORDER");
  await advance(actor.id, step, { skipped: def.key });
  auditAsync({ actor, action: "onboarding.step_skipped", entityType: "User", entityId: actor.id, metadata: { step, key: def.key }, ...meta });
  return getOnboarding(actor.id);
}

/** The account's phone number (checkout and address forms pre-fill it). */
export async function getUserPhone(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { phone: true } });
  return user?.phone ?? null;
}

/** Active (not revoked, not expired) sessions for the security page, newest activity first. */
export function listActiveSessions(userId: string) {
  return prisma.session.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
    select: { id: true, userAgent: true, ipAddress: true, createdAt: true, lastSeenAt: true, expiresAt: true, rememberMe: true },
  });
}

/** Account status and stored notification preferences for the preferences page. */
export function getPreferencesState(userId: string) {
  return prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { status: true, profile: { select: { notificationPrefs: true } } } });
}
