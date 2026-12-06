import "server-only";
import { runInBackground } from "@/lib/background";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import type { RoleName } from "@prisma/client";
import { prisma } from "../db";
import { env } from "../env";
import { hashToken, newToken } from "./tokens";

export const SESSION_COOKIE = "cl_session";

export type CurrentUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: RoleName;
  emailVerified: boolean;
  onboardingCompleted: boolean;
  sessionId: string;
};

export async function createSession(input: {
  userId: string;
  rememberMe: boolean;
  userAgent?: string | null;
  ip?: string | null;
}) {
  const token = newToken();
  const hours = input.rememberMe ? env.sessionRememberTtlHours : env.sessionTtlHours;
  const expiresAt = new Date(Date.now() + hours * 3600_000);
  const session = await prisma.session.create({
    data: {
      userId: input.userId,
      tokenHash: hashToken(token),
      rememberMe: input.rememberMe,
      userAgent: input.userAgent?.slice(0, 300),
      ipAddress: input.ip ?? undefined,
      expiresAt,
    },
  });
  return { token, session };
}

export function sessionCookieOptions(expiresAt: Date, rememberMe: boolean) {
  return {
    name: SESSION_COOKIE,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env.isProd && env.appUrl.startsWith("https"),
    path: "/",
    // Without "remember me" the cookie is a browser-session cookie; the server still enforces expiresAt.
    ...(rememberMe ? { expires: expiresAt } : {}),
  };
}

/** Resolve a raw session token to the user, enforcing expiry and revocation. */
export async function userFromToken(token: string | undefined | null): Promise<CurrentUser | null> {
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { include: { role: true, profile: { select: { onboardingCompletedAt: true } } } } },
  });
  if (!session || session.revokedAt || session.expiresAt.getTime() < Date.now()) return null;
  const u = session.user;
  if (u.status === "DEACTIVATED" || u.status === "SUSPENDED") return null;
  if (Date.now() - session.lastSeenAt.getTime() > 5 * 60_000) {
    runInBackground(prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }));
  }
  return {
    id: u.id,
    email: u.email,
    firstName: u.firstName,
    lastName: u.lastName,
    role: u.role.name,
    emailVerified: !!u.emailVerifiedAt,
    onboardingCompleted: u.role.name !== "CUSTOMER" || !!u.profile?.onboardingCompletedAt,
    sessionId: session.id,
  };
}

/** Accepts the session cookie (web) or `Authorization: Bearer <token>` (mobile / API clients). */
export function tokenFromRequestParts(cookieValue: string | undefined, authorization: string | null) {
  if (authorization?.startsWith("Bearer ")) return { token: authorization.slice(7).trim(), via: "bearer" as const };
  if (cookieValue) return { token: cookieValue, via: "cookie" as const };
  return null;
}

/** Current user for Server Components, memoised per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const [c, h] = await Promise.all([cookies(), headers()]);
  const t = tokenFromRequestParts(c.get(SESSION_COOKIE)?.value, h.get("authorization"));
  return userFromToken(t?.token);
});

export async function revokeSession(sessionId: string) {
  await prisma.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function revokeAllSessions(userId: string, exceptSessionId?: string) {
  await prisma.session.updateMany({
    where: { userId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
    data: { revokedAt: new Date() },
  });
}
