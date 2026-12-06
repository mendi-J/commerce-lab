import "server-only";
import type { AuditResult } from "@prisma/client";
import { runInBackground } from "./background";
import { prisma, type Tx } from "./db";

export type AuditActor = { id: string; role: string } | null;
export type AuditInput = {
  actor: AuditActor;
  action: string;
  entityType: string;
  entityId?: string | null;
  result?: AuditResult;
  metadata?: Record<string, unknown>;
  ip?: string | null;
  userAgent?: string | null;
};

export async function audit(input: AuditInput, tx: Tx = prisma) {
  await tx.auditLog.create({
    data: {
      actorId: input.actor?.id,
      actorRole: input.actor?.role,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? undefined,
      result: input.result ?? "SUCCESS",
      metadata: (input.metadata ?? {}) as object,
      ipAddress: input.ip ?? undefined,
      userAgent: input.userAgent?.slice(0, 300) ?? undefined,
    },
  });
}

/** Fire-and-forget variant for non-transactional paths; kept alive past the response by `after()`. */
export function auditAsync(input: AuditInput) {
  runInBackground(audit(input));
}
