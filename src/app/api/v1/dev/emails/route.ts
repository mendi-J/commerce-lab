import { z } from "zod";
import { route } from "@/lib/api";
import { prisma } from "@/lib/db";
import { parse } from "@/lib/validation";
import { requireDevMailbox } from "@/server/http";

const q = z.object({ to: z.string().max(254).optional(), limit: z.coerce.number().int().min(1).max(100).default(30) });

/** Development email/SMS simulation inbox. Disabled unless DEV_MAILBOX_ENABLED=true. */
export const GET = route({}, async (ctx) => {
  requireDevMailbox();
  const f = parse(q, ctx.query);
  return { items: await prisma.emailMessage.findMany({ where: f.to ? { to: f.to.toLowerCase() } : {}, orderBy: { createdAt: "desc" }, take: f.limit }) };
});
