import { route } from "@/lib/api";
import { validationError } from "@/lib/errors";
import { updateAvatar } from "@/server/account";

export const POST = route({ auth: "required" }, async (ctx) => {
  const form = await ctx.req.formData().catch(() => null);
  const file = form?.get("avatar");
  if (!(file instanceof File)) throw validationError({ avatar: "Choose an image to upload" });
  return updateAvatar(ctx.actor, file, { ip: ctx.ip, userAgent: ctx.userAgent });
});
export const DELETE = route({ auth: "required" }, async (ctx) => updateAvatar(ctx.actor, null, { ip: ctx.ip }));
