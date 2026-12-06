"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { Button } from "@/components/ui/button";
import { Checkbox, Input } from "@/components/ui/field";
import { Alert } from "@/components/ui/misc";
import { useApiForm } from "@/components/ui/use-api-form";
import { PasswordChecklist, PasswordInput, passwordValid } from "./fields";

type Form = { firstName: string; lastName: string; email: string; phone: string; password: string; confirmPassword: string; acceptTerms: boolean };
const EMPTY: Form = { firstName: "", lastName: "", email: "", phone: "", password: "", confirmPassword: "", acceptTerms: false };

export const NG_PHONE = /^(\+234|234|0)[789][01]\d{8}$/;

function validate(f: Form) {
  const e: Record<string, string> = {};
  if (!f.firstName.trim()) e.firstName = "First name is required";
  else if (f.firstName.trim().length > 60) e.firstName = "First name is too long";
  if (!f.lastName.trim()) e.lastName = "Last name is required";
  else if (f.lastName.trim().length > 60) e.lastName = "Last name is too long";
  if (!f.email.trim()) e.email = "Email is required";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) e.email = "Enter a valid email address";
  if (!f.phone.trim()) e.phone = "Phone number is required";
  else if (!NG_PHONE.test(f.phone.replace(/[\s-]/g, ""))) e.phone = "Enter a valid Nigerian phone number, e.g. 08012345678";
  if (!f.password) e.password = "Password is required";
  else if (!passwordValid(f.password)) e.password = "Password doesn't meet all the requirements below";
  if (!f.confirmPassword) e.confirmPassword = "Confirm your password";
  else if (f.password !== f.confirmPassword) e.confirmPassword = "Passwords do not match";
  if (!f.acceptTerms) e.acceptTerms = "You must accept the terms and conditions";
  return e;
}

export function RegisterForm({ next }: { next?: string }) {
  const router = useRouter();
  const { errors, setErrors, formError, submitting, run, clearField } = useApiForm();
  const [form, setForm] = useState<Form>(EMPTY);
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    clearField(k);
  };
  // Validate a single field when the user leaves it, so mistakes show up early.
  const blur = (k: keyof Form) => {
    setTouched((t) => ({ ...t, [k]: true }));
    const e = validate(form)[k];
    if (e && (form[k] !== "" || touched[k])) setErrors((prev) => ({ ...prev, [k]: e }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local = validate(form);
    if (Object.keys(local).length) {
      setErrors(local);
      document.querySelector<HTMLElement>(`[name="${Object.keys(local)[0]}"]`)?.focus();
      return;
    }
    const res = await run(() => api<{ next: string }>("/api/v1/auth/register", { body: { ...form, email: form.email.trim(), phone: form.phone.trim() } }));
    if (!res) return;
    router.replace(next ? `/onboarding?next=${encodeURIComponent(next)}` : res.next);
    router.refresh();
  };

  const field = (k: keyof Form) => ({
    name: k,
    value: form[k] as string,
    error: errors[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(k, e.target.value),
    onBlur: () => blur(k),
    "data-testid": `register-${k}`,
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-4" data-testid="register-form">
      {formError && <Alert tone="error">{formError}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="First name" autoComplete="given-name" required {...field("firstName")} />
        <Input label="Last name" autoComplete="family-name" required {...field("lastName")} />
      </div>
      <Input label="Email address" type="email" autoComplete="email" required {...field("email")} />
      <Input label="Phone number" type="tel" autoComplete="tel" placeholder="08012345678" hint="Nigerian mobile number. We'll use it for delivery updates." required {...field("phone")} />
      <div className="space-y-2">
        <PasswordInput label="Password" autoComplete="new-password" required {...field("password")} />
        <PasswordChecklist password={form.password} />
      </div>
      <PasswordInput label="Confirm password" autoComplete="new-password" required {...field("confirmPassword")} />
      <Checkbox
        name="acceptTerms"
        checked={form.acceptTerms}
        onChange={(e) => set("acceptTerms", e.target.checked)}
        error={errors.acceptTerms}
        data-testid="register-terms"
        label={
          <>
            I agree to the{" "}
            <Link href="/about#terms" target="_blank" className="font-medium text-brand-700 underline">
              terms and conditions
            </Link>{" "}
            and{" "}
            <Link href="/about#privacy" target="_blank" className="font-medium text-brand-700 underline">
              privacy policy
            </Link>
          </>
        }
      />
      <Button type="submit" className="w-full" loading={submitting} data-testid="register-submit">
        Create account
      </Button>
    </form>
  );
}
