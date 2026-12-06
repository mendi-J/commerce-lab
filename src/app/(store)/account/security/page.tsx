import type { Metadata } from "next";
import { requireCustomer } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/ui/misc";
import { ChangePasswordForm, SessionsList, type SessionRow } from "@/components/account/security-forms";

export const metadata: Metadata = { title: "Security · CommerceLab" };

export default async function SecurityPage() {
  const user = await requireCustomer("/account/security");
  const sessions = await prisma.session.findMany({
    where: { userId: user.id, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
    select: { id: true, userAgent: true, ipAddress: true, createdAt: true, lastSeenAt: true, expiresAt: true, rememberMe: true },
  });
  const rows: SessionRow[] = sessions.map((s) => ({ ...s, createdAt: s.createdAt.toISOString(), lastSeenAt: s.lastSeenAt.toISOString(), expiresAt: s.expiresAt.toISOString() }));
  return (
    <div className="space-y-6">
      <PageHeader title="Security" description="Keep your account safe: update your password and review active sessions." />
      <ChangePasswordForm />
      <SessionsList sessions={rows} currentId={user.sessionId} />
    </div>
  );
}
