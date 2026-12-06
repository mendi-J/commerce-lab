import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { AuthCard } from "@/components/auth/auth-card";
import { VerifyEmailForm } from "@/components/auth/verify-email-form";

export const metadata: Metadata = { title: "Verify your email · CommerceLab" };

export default async function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  const { code } = await searchParams;
  const c = typeof code === "string" && /^\d{6}$/.test(code) ? code : undefined;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(c ? `/verify-email?code=${c}` : "/verify-email")}`);
  const continueTo = user.role !== "CUSTOMER" ? "/admin" : user.onboardingCompleted ? "/account" : "/onboarding";
  return (
    <AuthCard title="Verify your email" description="Confirming your email keeps your account secure and lets us send order updates.">
      <VerifyEmailForm email={user.email} initialCode={c} alreadyVerified={user.emailVerified} continueTo={continueTo} />
    </AuthCard>
  );
}
