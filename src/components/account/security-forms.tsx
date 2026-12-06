"use client";

import { TimeAgo } from "@/components/ui/time-ago";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Laptop, LogOut, Smartphone } from "lucide-react";
import { api } from "@/lib/client";
import { formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Alert, Badge, Card, CardHeader } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useApiForm } from "@/components/ui/use-api-form";
import { PasswordChecklist, PasswordInput, passwordValid } from "@/components/auth/fields";
import { deviceSummary } from "./constants";

export function ChangePasswordForm() {
  const toast = useToast();
  const router = useRouter();
  const { errors, setErrors, formError, submitting, run, clearField } = useApiForm();
  const [v, setV] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [done, setDone] = useState(false);
  const set = (k: keyof typeof v, val: string) => {
    setV((x) => ({ ...x, [k]: val }));
    clearField(k);
    setDone(false);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!v.currentPassword) local.currentPassword = "Enter your current password";
    if (!passwordValid(v.newPassword)) local.newPassword = "Password doesn't meet all the requirements below";
    else if (v.newPassword === v.currentPassword) local.newPassword = "Choose a password you haven't used here";
    if (v.newPassword !== v.confirmPassword) local.confirmPassword = "Passwords do not match";
    if (Object.keys(local).length) return setErrors(local);
    const res = await run(() => api("/api/v1/auth/change-password", { body: v }));
    if (res) {
      setV({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setDone(true);
      toast({ tone: "success", title: "Password changed", description: "Other devices have been signed out." });
      router.refresh();
    }
  };
  return (
    <Card>
      <CardHeader title="Change password" description="Changing your password signs you out everywhere except this device." />
      <form onSubmit={submit} noValidate className="max-w-lg space-y-4 p-5" data-testid="change-password-form">
        {formError && <Alert tone="error">{formError}</Alert>}
        {done && <Alert tone="success">Your password has been changed.</Alert>}
        <PasswordInput label="Current password" autoComplete="current-password" value={v.currentPassword} onChange={(e) => set("currentPassword", e.target.value)} error={errors.currentPassword} data-testid="cp-current" required />
        <div className="space-y-2">
          <PasswordInput label="New password" autoComplete="new-password" value={v.newPassword} onChange={(e) => set("newPassword", e.target.value)} error={errors.newPassword} data-testid="cp-new" required />
          <PasswordChecklist password={v.newPassword} />
        </div>
        <PasswordInput label="Confirm new password" autoComplete="new-password" value={v.confirmPassword} onChange={(e) => set("confirmPassword", e.target.value)} error={errors.confirmPassword} data-testid="cp-confirm" required />
        <Button type="submit" loading={submitting} data-testid="cp-submit">
          Update password
        </Button>
      </form>
    </Card>
  );
}

export type SessionRow = { id: string; userAgent: string | null; ipAddress: string | null; createdAt: string; lastSeenAt: string; expiresAt: string; rememberMe: boolean };

export function SessionsList({ sessions, currentId }: { sessions: SessionRow[]; currentId: string }) {
  const router = useRouter();
  const toast = useToast();
  const { formError, submitting, run } = useApiForm();
  const [revoking, setRevoking] = useState<string | "others" | null>(null);
  const others = sessions.filter((s) => s.id !== currentId);
  const sorted = [...sessions].sort((a, b) => (a.id === currentId ? -1 : b.id === currentId ? 1 : 0));

  const revoke = async () => {
    const ids = revoking === "others" ? others.map((s) => s.id) : revoking ? [revoking] : [];
    const res = await run(async () => {
      for (const id of ids) await api(`/api/v1/account/sessions/${id}`, { method: "DELETE" });
      return true;
    });
    if (res) {
      toast({ tone: "success", title: ids.length > 1 ? `Signed out of ${ids.length} devices` : "Device signed out" });
      setRevoking(null);
      router.refresh();
    }
  };

  return (
    <Card>
      <CardHeader
        title="Where you're signed in"
        description="Sign out of any session you don't recognise."
        action={
          others.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => setRevoking("others")} data-testid="sessions-revoke-others">
              Sign out all other devices
            </Button>
          )
        }
      />
      {formError && (
        <Alert tone="error" className="m-5 mb-0">
          {formError}
        </Alert>
      )}
      <ul className="divide-y divide-slate-100" data-testid="sessions-list">
        {sorted.map((s) => {
          const current = s.id === currentId;
          const mobile = /Android|iPhone|iPad|Mobile/.test(s.userAgent ?? "");
          const Icon = mobile ? Smartphone : Laptop;
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-4" data-testid="session-row" data-current={current || undefined}>
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900">
                  {deviceSummary(s.userAgent)}
                  {current && <Badge tone="green">This device</Badge>}
                  {s.rememberMe && <Badge>Remembered</Badge>}
                </p>
                <p className="text-xs text-slate-500">
                  {s.ipAddress ?? "Unknown IP"} · Signed in {formatDateTime(s.createdAt)} · Active <TimeAgo date={s.lastSeenAt} /> · Expires {formatDateTime(s.expiresAt)}
                </p>
              </div>
              {!current && (
                <Button variant="ghost" size="sm" onClick={() => setRevoking(s.id)} data-testid="session-revoke">
                  <LogOut className="h-4 w-4" /> Sign out
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={!!revoking}
        onClose={() => setRevoking(null)}
        onConfirm={revoke}
        loading={submitting}
        tone="danger"
        title={revoking === "others" ? "Sign out all other devices?" : "Sign out this device?"}
        description="Anyone using that session will need to sign in again."
        confirmLabel="Sign out"
      />
    </Card>
  );
}
