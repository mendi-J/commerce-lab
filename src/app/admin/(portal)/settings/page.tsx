import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth/guards";
import { getAdminSettings } from "@/server/admin/settings";
import { PageHeader } from "@/components/ui/misc";
import { SettingsForm } from "@/components/admin/settings-form";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireStaff("settings.write", "/admin/settings");
  const s = await getAdminSettings();
  return (
    <>
      <PageHeader
        title="Store settings"
        description={<>Delivery, tax and checkout rules. Every change is recorded in the <Link href="/admin/audit-logs?q=admin.settings_updated" className="text-brand-700 hover:underline">audit log</Link>.</>}
      />
      <SettingsForm
        initial={{
          delivery: s.delivery,
          commerce: { vatRate: s.commerce.vatRate, paymentWindowMinutes: s.commerce.paymentWindowMinutes, refundWindowDays: s.commerce.refundWindowDays, maxQuantityPerItem: s.commerce.maxQuantityPerItem },
        }}
      />
    </>
  );
}
