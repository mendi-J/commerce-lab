import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { isStaff } from "@/lib/auth/rbac";
import { env } from "@/lib/env";
import { AuthCard } from "@/components/auth/auth-card";
import { LoginForm } from "@/components/auth/login-form";
import { safeNext } from "@/components/account/constants";

export const metadata: Metadata = { title: "Sign in · CommerceLab" };

const str = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = str(sp.next);
  const user = await getCurrentUser();
  if (user) redirect(isStaff(user.role) ? "/admin" : safeNext(next));
  const demo = env.demoAccountsEnabled
    ? [
        { email: "customer@commercelab.demo", label: "Customer" },
        { email: "admin@commercelab.demo", label: "Admin" },
        { email: "support@commercelab.demo", label: "Support agent" },
      ]
    : [];
  return (
    <AuthCard
      title="Welcome back"
      description="Sign in to track orders, manage payments and get support."
      footer={
        <>
          New to CommerceLab?{" "}
          <Link href={next ? `/register?next=${encodeURIComponent(next)}` : "/register"} className="font-medium text-brand-700 hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <LoginForm next={next} expired={str(sp.expired) === "1"} reset={str(sp.reset) === "1"} demo={demo} />
    </AuthCard>
  );
}
