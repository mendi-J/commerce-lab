"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Input } from "@/components/ui/field";
import { Alert } from "@/components/ui/misc";
import { useApiForm } from "@/components/ui/use-api-form";
import { api } from "@/lib/client";

const DEMO = [
  { label: "Administrator", email: "admin@commercelab.demo" },
  { label: "Support agent", email: "support@commercelab.demo" },
];

export function AdminLoginForm({ next, demo }: { next: string; demo: boolean }) {
  const router = useRouter();
  const { errors, formError, submitting, run, clearField } = useApiForm();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [show, setShow] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await run(() => api<{ next: string }>("/api/v1/auth/login", { body: { email, password, rememberMe: remember, portal: "admin" } }));
    if (res) {
      router.replace(next);
      router.refresh();
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4" data-testid="admin-login-form">
      {formError && <Alert tone="error">{formError}</Alert>}
      <Input label="Work email" type="email" name="email" autoComplete="username" required value={email} onChange={(e) => { setEmail(e.target.value); clearField("email"); }} error={errors.email} data-testid="admin-login-email" />
      <div className="relative">
        <Input label="Password" type={show ? "text" : "password"} name="password" autoComplete="current-password" required value={password} onChange={(e) => { setPassword(e.target.value); clearField("password"); }} error={errors.password} data-testid="admin-login-password" />
        <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2 top-[30px] rounded p-1.5 text-slate-400 hover:text-slate-600">
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      <Checkbox label="Keep me signed in on this device" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
      <Button type="submit" className="w-full" loading={submitting} data-testid="admin-login-submit">
        Sign in to admin
      </Button>
      {demo && (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-slate-600">
          <p className="font-medium text-slate-700">Demo staff accounts (password Demo@12345)</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {DEMO.map((d) => (
              <button key={d.email} type="button" onClick={() => { setEmail(d.email); setPassword("Demo@12345"); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-100">
                {d.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </form>
  );
}
