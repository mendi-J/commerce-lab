"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { api } from "@/lib/client";
import { Button, ButtonLink } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useApiForm } from "@/components/ui/use-api-form";
import { CodeInput, DevCodeHint } from "./fields";
import { useCooldown } from "./use-cooldown";

export function VerifyEmailForm({ email, initialCode, alreadyVerified, continueTo }: { email: string; initialCode?: string; alreadyVerified: boolean; continueTo: string }) {
  const router = useRouter();
  const toast = useToast();
  const { errors, setErrors, formError, submitting, run } = useApiForm();
  const resend = useApiForm();
  const [code, setCode] = useState(initialCode ?? "");
  const [verified, setVerified] = useState(alreadyVerified);
  const [devCode, setDevCode] = useState<string | null>(null);
  const cooldown = useCooldown(0);

  if (verified) {
    return (
      <div className="space-y-4 text-center" data-testid="verify-success">
        <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
        <p className="text-sm text-slate-600">
          <span className="font-medium text-slate-900">{email}</span> is verified.
        </p>
        <ButtonLink href={continueTo} className="w-full" data-testid="verify-continue">
          Continue
        </ButtonLink>
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) return setErrors({ code: "Enter the 6-digit code" });
    const res = await run(() => api("/api/v1/auth/verify-email", { body: { code } }));
    if (res) {
      setVerified(true);
      toast({ tone: "success", title: "Email verified" });
      router.refresh();
    }
  };

  const onResend = async () => {
    const res = await resend.run(() => api<{ sent?: boolean; devCode?: string; alreadyVerified?: boolean }>("/api/v1/auth/verify-email/resend", { method: "POST" }));
    if (!res) return;
    if (res.alreadyVerified) return setVerified(true);
    setDevCode(res.devCode ?? null);
    cooldown.start(60);
    toast({ tone: "success", title: "New code sent", description: `Check ${email}` });
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <p className="text-sm text-slate-600">
        We sent a 6-digit code to <span className="font-medium text-slate-900">{email}</span>. It expires in 15 minutes.
      </p>
      {(formError || resend.formError) && <Alert tone="error">{formError ?? resend.formError}</Alert>}
      <CodeInput value={code} onChange={setCode} error={errors.code} autoFocus data-testid="verify-code" />
      <DevCodeHint code={devCode} />
      <Button type="submit" className="w-full" loading={submitting} disabled={code.length !== 6} data-testid="verify-submit">
        Verify email
      </Button>
      <div className="flex items-center justify-between text-sm">
        <button type="button" onClick={onResend} disabled={cooldown.active || resend.submitting} className="font-medium text-brand-700 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline" data-testid="verify-resend">
          {resend.submitting ? "Sending…" : cooldown.active ? `Resend code in ${cooldown.left}s` : "Resend code"}
        </button>
        <Link href={continueTo} className="text-slate-500 hover:text-slate-700">
          Do this later
        </Link>
      </div>
    </form>
  );
}
