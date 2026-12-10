import "server-only";
import { NextResponse } from "next/server";
import type { RouteContext } from "@/lib/api";
import { env } from "@/lib/env";
import { notFound } from "@/lib/errors";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth/session";
import { CART_COOKIE, newGuestToken, type CartOwner } from "./cart";

/** Signed-in users own their cart; guests are identified by a random httpOnly cookie. */
export function cartOwner<P>(ctx: RouteContext<P>, create: boolean): { owner: CartOwner | null; newToken?: string } {
  if (ctx.user) return { owner: { userId: ctx.user.id } };
  const token = ctx.req.cookies.get(CART_COOKIE)?.value;
  if (token) return { owner: { guestToken: token } };
  if (!create) return { owner: null };
  const t = newGuestToken();
  return { owner: { guestToken: t }, newToken: t };
}

export function withGuestCookie(res: NextResponse, token?: string) {
  if (token) {
    res.cookies.set(CART_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: env.isProd && env.appUrl.startsWith("https"),
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }
  return res;
}

export function setSessionCookie(res: NextResponse, token: string, expiresAt: Date, rememberMe: boolean) {
  const { name, ...opts } = sessionCookieOptions(expiresAt, rememberMe);
  res.cookies.set(name, token, opts);
  return res;
}

export function clearSessionCookie(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}

/** Mobile/API clients opt in to receiving the raw session token with this header. */
export const wantsToken = <P,>(ctx: RouteContext<P>) => ctx.req.headers.get("x-client-type") === "mobile";

export function requireDevMailbox() {
  if (!env.devMailboxEnabled) throw notFound("Page");
}

export async function formDataParts<P>(ctx: RouteContext<P>) {
  const type = ctx.req.headers.get("content-type") ?? "";
  if (type.includes("multipart/form-data")) {
    const form = await ctx.req.formData();
    const fields: Record<string, unknown> = {};
    const files: File[] = [];
    form.forEach((v, k) => {
      if (typeof v === "string") fields[k] = v;
      else files.push(v);
    });
    return { fields, files };
  }
  return { fields: (await ctx.body()) as Record<string, unknown>, files: [] as File[] };
}
