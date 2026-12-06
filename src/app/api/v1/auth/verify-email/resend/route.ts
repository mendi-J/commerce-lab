import { route } from "@/lib/api";
import { sendEmailVerification } from "@/server/auth";

export const POST = route({ auth: "required", rateLimit: { name: "verify-resend", limit: 5, windowSec: 600, by: "user" } }, async (ctx) =>
  sendEmailVerification(ctx.user.id),
);
