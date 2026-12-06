import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { env } from "../env";

export const newToken = () => randomBytes(32).toString("base64url");

/** HMAC so a leaked database cannot be used to forge session cookies or reset links. */
export const hashToken = (token: string) =>
  createHmac("sha256", env.sessionSecret).update(token).digest("hex");

export function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}
