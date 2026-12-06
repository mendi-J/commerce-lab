"use client";

import Link from "next/link";
import { useState } from "react";
import { MailCheck } from "lucide-react";
import { api } from "@/lib/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Alert } from "@/components/ui/misc";
import { useApiForm } from "@/components/ui/use-api-form";

export function ForgotPasswordForm() {
  const { errors, setErrors, formError, submitting, run, clearField } = useApiForm();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<{ devResetUrl?: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setErrors({ email: email.trim() ? "Enter a valid email address" : "Email is required" });
    const res = await run(() => api<{ sent: true; devResetUrl?: string }>("/api/v1/auth/forgot-password", { body: { email: email.trim() } }));
    if (res) setSent(res);
  };

  if (sent) {
    return (
      <div className="space-y-4 text-center" data-testid="forgot-success">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-700">
          <MailCheck className="h-6 w-6" />
        </div>
        <p className="text-sm text-slate-600">
          If an account exists for <span className="font-medium text-slate-900">{email.trim()}</span>, we&apos;ve sent a link to reset your password. The link expires in 30 minutes.
        </p>
        {sent.devResetUrl && (
          <Alert tone="warning" title="Demo mode">
            Email is simulated.{" "}
            <Link href={sent.devResetUrl} className="font-medium underline" data-testid="dev-reset-link">
              Open the reset link
            </Link>
          </Alert>
        )}
        <div className="flex flex-col gap-2">
          <Button variant="outline" onClick={() => setSent(null)}>
            Use a different email
          </Button>
          <Link href="/login" className="text-sm font-medium text-brand-700 hover:underline">
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      <Input
        label="Email address"
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          clearField("email");
        }}
        error={errors.email}
        data-testid="forgot-email"
        required
      />
      <Button type="submit" className="w-full" loading={submitting} data-testid="forgot-submit">
        Send reset link
      </Button>
    </form>
  );
}
