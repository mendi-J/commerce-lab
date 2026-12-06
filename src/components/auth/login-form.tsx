"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { Button } from "@/components/ui/button";
import { Checkbox, Input } from "@/components/ui/field";
import { Alert } from "@/components/ui/misc";
import { useApiForm } from "@/components/ui/use-api-form";
import { PasswordInput } from "./fields";
import { safeNext } from "@/components/account/constants";

type LoginResult = { user: { role: string; firstName: string }; next: string };

export function LoginForm({ next, expired, reset, demo }: { next?: string; expired?: boolean; reset?: boolean; demo?: { email: string; label: string }[] }) {
  const router = useRouter();
  const { errors, formError, submitting, run, clearField, setErrors } = useApiForm();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!email.trim()) local.email = "Email is required";
    else if (!/^\S+@\S+\.\S+$/.test(email.trim())) local.email = "Enter a valid email address";
    if (!password) local.password = "Password is required";
    if (Object.keys(local).length) return setErrors(local);
    const res = await run(() => api<LoginResult>("/api/v1/auth/login", { body: { email: email.trim(), password, rememberMe } }));
    if (!res) return;
    // Staff always land in the admin portal; customers go back where they came from, or to onboarding.
    const target = res.user.role !== "CUSTOMER" ? "/admin" : next && res.next !== "/onboarding" ? safeNext(next) : res.next;
    router.replace(target);
    router.refresh();
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4" data-testid="login-form">
      {expired && (
        <Alert tone="warning" title="Your session has expired">
          Please sign in again to continue.
        </Alert>
      )}
      {reset && (
        <Alert tone="success" title="Password updated">
          Sign in with your new password.
        </Alert>
      )}
      {formError && (
        <div data-testid="login-error">
          <Alert tone="error">{formError}</Alert>
        </div>
      )}
      <Input
        label="Email address"
        type="email"
        name="email"
        autoComplete="email"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          clearField("email");
        }}
        error={errors.email}
        data-testid="login-email"
        required
      />
      <PasswordInput
        label="Password"
        name="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => {
          setPassword(e.target.value);
          clearField("password");
        }}
        error={errors.password}
        data-testid="login-password"
        required
      />
      <div className="flex items-center justify-between gap-3">
        <Checkbox label="Remember me for 30 days" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} data-testid="login-remember" />
        <Link href="/forgot-password" className="text-sm font-medium text-brand-700 hover:underline">
          Forgot password?
        </Link>
      </div>
      <Button type="submit" className="w-full" loading={submitting} data-testid="login-submit">
        Sign in
      </Button>
      {demo && demo.length > 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-slate-600">
          <p className="mb-2 font-semibold text-slate-700">Demo accounts (password Demo@12345)</p>
          <div className="flex flex-wrap gap-2">
            {demo.map((d) => (
              <button
                key={d.email}
                type="button"
                className="rounded-md border border-slate-300 bg-white px-2 py-1 font-medium text-slate-700 hover:border-brand-400 hover:text-brand-700"
                onClick={() => {
                  setEmail(d.email);
                  setPassword("Demo@12345");
                  setErrors({});
                }}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </form>
  );
}
