import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/guards";
import { isStaff } from "@/lib/auth/rbac";
import { getOnboarding } from "@/server/account";
import { listCategories } from "@/server/catalog";
import { OnboardingWizard, type OnboardingState } from "@/components/account/onboarding-wizard";
import { safeNext } from "@/components/account/constants";

export const metadata: Metadata = { title: "Set up your account · CommerceLab" };

export default async function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  const user = await requireUser("/onboarding");
  if (isStaff(user.role)) redirect("/admin");
  const { next } = await searchParams;
  const [state, categories] = await Promise.all([getOnboarding(user.id), listCategories()]);
  // Dates/JSON need to cross the server→client boundary as plain values.
  const initial = JSON.parse(JSON.stringify(state)) as OnboardingState;
  return (
    <OnboardingWizard
      initial={initial}
      categories={categories.map((c) => ({ id: c.id, name: c.name, slug: c.slug, description: c.description, productCount: c.productCount }))}
      exitTo={safeNext(typeof next === "string" ? next : undefined)}
    />
  );
}
