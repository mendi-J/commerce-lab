import { route } from "@/lib/api";
import { getAttachment } from "@/server/support";

export const GET = route<{ id: string }>({ auth: "required" }, async (ctx) => {
  const a = await getAttachment(ctx.actor, ctx.params.id);
  const inline = a.mimeType.startsWith("image/") || a.mimeType === "application/pdf";
  return new Response(new Uint8Array(a.data), {
    headers: {
      "content-type": a.mimeType,
      "content-disposition": `${inline ? "inline" : "attachment"}; filename="${a.fileName}"`,
      "cache-control": "private, max-age=300",
      "x-content-type-options": "nosniff",
    },
  });
});
