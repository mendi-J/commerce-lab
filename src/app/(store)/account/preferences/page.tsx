import type { Metadata } from "next";
import { requireCustomer } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { resolvePrefs } from "@/server/notifications";
import { PageHeader } from "@/components/ui/misc";
import { DeactivationCard, NotificationPrefsForm } from "@/components/account/preferences-forms";
import type { NotificationPrefs } from "@/components/account/constants";

export const metadata: Metadata = { title: "Preferences · CommerceLab" };

export default async function PreferencesPage() {
  const user = await requireCustomer("/account/preferences");
  const me = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { status: true, profile: { select: { notificationPrefs: true } } } });
  const prefs = resolvePrefs(me.profile?.notificationPrefs) as NotificationPrefs;
  return (
    <div className="space-y-6">
      <PageHeader title="Preferences" description="Control notifications and your account status." />
      <NotificationPrefsForm initial={prefs} />
      <DeactivationCard status={me.status} />
    </div>
  );
}
