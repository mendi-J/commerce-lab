import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { isStaff } from "@/lib/auth/rbac";
import { AuthCard } from "@/components/auth/auth-card";
import { RegisterForm } from "@/components/auth/register-form";
import { safeNext } from "@/components/account/constants";

export const metadata: Metadata = { title: "Create account · CommerceLab" };

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  const user = await getCurrentUser();
  if (user) redirect(isStaff(user.role) ? "/admin" : user.onboardingCompleted ? safeNext(next) : "/onboarding");
  return (
    <AuthCard
      className="max-w-lg"
      title="Create your account"
      description="Shop thousands of products with fast delivery across Nigeria."
      footer={
        <>
          Already have an account?{" "}
          <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="font-medium text-brand-700 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <RegisterForm next={next ? safeNext(next) : undefined} />
    </AuthCard>
  );
}
