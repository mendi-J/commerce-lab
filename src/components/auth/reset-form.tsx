"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { useApiForm } from "@/components/ui/use-api-form";
import { PasswordChecklist, PasswordInput, passwordValid } from "./fields";

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const { errors, setErrors, formError, submitting, run, clearField } = useApiForm();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirm] = useState("");

  if (!token) {
    return (
      <Alert tone="error" title="Invalid reset link">
        This link is missing its token.{" "}
        <Link href="/forgot-password" className="font-medium underline">
          Request a new one
        </Link>
        .
      </Alert>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!passwordValid(password)) local.password = "Password doesn't meet all the requirements below";
    if (password !== confirmPassword) local.confirmPassword = "Passwords do not match";
    if (Object.keys(local).length) return setErrors(local);
    const res = await run(() => api("/api/v1/auth/reset-password", { body: { token, password, confirmPassword } }));
    if (res) router.replace("/login?reset=1");
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {formError && (
        <Alert tone="error">
          {formError}{" "}
          <Link href="/forgot-password" className="font-medium underline">
            Request a new link
          </Link>
        </Alert>
      )}
      <div className="space-y-2">
        <PasswordInput
          label="New password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            clearField("password");
          }}
          error={errors.password}
          data-testid="reset-password"
          required
        />
        <PasswordChecklist password={password} />
      </div>
      <PasswordInput
        label="Confirm new password"
        autoComplete="new-password"
        value={confirmPassword}
        onChange={(e) => {
          setConfirm(e.target.value);
          clearField("confirmPassword");
        }}
        error={errors.confirmPassword}
        data-testid="reset-confirm"
        required
      />
      <p className="text-xs text-slate-500">For your security, you&apos;ll be signed out of all devices.</p>
      <Button type="submit" className="w-full" loading={submitting} data-testid="reset-submit">
        Update password
      </Button>
    </form>
  );
}
