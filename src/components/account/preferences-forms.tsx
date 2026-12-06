"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/field";
import { Alert, Card, CardHeader } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useApiForm } from "@/components/ui/use-api-form";
import { NotificationPrefsTable } from "./notification-prefs-table";
import type { NotificationPrefs } from "./constants";

export function NotificationPrefsForm({ initial }: { initial: NotificationPrefs }) {
  const toast = useToast();
  const { formError, submitting, run } = useApiForm();
  const [prefs, setPrefs] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const dirty = JSON.stringify(prefs) !== JSON.stringify(saved);
  const save = async () => {
    const res = await run(() => api<{ preferences: NotificationPrefs }>("/api/v1/account/notification-preferences", { method: "PUT", body: prefs }));
    if (res) {
      setPrefs(res.preferences);
      setSaved(res.preferences);
      toast({ tone: "success", title: "Notification preferences saved" });
    }
  };
  return (
    <Card>
      <CardHeader title="Notifications" description="Choose which updates you get in the app and by email." />
      <div className="space-y-4 p-5" data-testid="notification-prefs">
        {formError && <Alert tone="error">{formError}</Alert>}
        <NotificationPrefsTable value={prefs} onChange={setPrefs} />
        <div className="flex items-center justify-end gap-3">
          {dirty && <span className="text-xs text-slate-500">Unsaved changes</span>}
          {dirty && (
            <Button variant="ghost" onClick={() => setPrefs(saved)} disabled={submitting}>
              Reset
            </Button>
          )}
          <Button onClick={save} loading={submitting} disabled={!dirty} data-testid="prefs-save">
            Save preferences
          </Button>
        </div>
      </div>
    </Card>
  );
}

export function DeactivationCard({ status }: { status: string }) {
  const router = useRouter();
  const toast = useToast();
  const { errors, setErrors, formError, submitting, run, clearField } = useApiForm();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const requested = status === "DEACTIVATION_REQUESTED";

  const request = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3) return setErrors({ reason: "Tell us why you're leaving" });
    const res = await run(() => api("/api/v1/account/deactivation", { body: { reason: reason.trim() } }));
    if (res) {
      setOpen(false);
      setReason("");
      toast({ tone: "info", title: "Deactivation requested", description: "Our team will review your request." });
      router.refresh();
    }
  };
  const cancel = async () => {
    const res = await run(() => api("/api/v1/account/deactivation", { method: "DELETE" }));
    if (res) {
      toast({ tone: "success", title: "Deactivation request cancelled" });
      router.refresh();
    }
  };

  return (
    <Card id="deactivate" className={requested ? "border-amber-200" : "border-red-100"}>
      <CardHeader title="Deactivate account" description="Close your CommerceLab account. Order history is kept for legal and tax purposes." />
      <div className="space-y-4 p-5" data-testid="deactivation">
        {!open && formError && <Alert tone="error">{formError}</Alert>}
        {requested ? (
          <>
            <Alert tone="warning" title="Deactivation pending review">
              We&apos;ve received your request. Until it&apos;s processed you can keep using your account, or cancel the request.
            </Alert>
            <Button variant="outline" onClick={cancel} loading={submitting} data-testid="deactivation-cancel">
              Cancel deactivation request
            </Button>
          </>
        ) : (
          <>
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
              <li>Orders in progress must be delivered or cancelled first.</li>
              <li>Any wallet balance should be used or refunded before deactivation.</li>
              <li>An administrator reviews every request.</li>
            </ul>
            <Button variant="danger" onClick={() => setOpen(true)} data-testid="deactivation-open">
              Request deactivation
            </Button>
          </>
        )}
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} title="Request account deactivation" description="We're sorry to see you go. Your feedback helps us improve.">
        <form onSubmit={request} noValidate className="space-y-4">
          {formError && <Alert tone="error">{formError}</Alert>}
          <Textarea label="Why are you leaving?" required rows={4} maxLength={500} value={reason} onChange={(e) => { setReason(e.target.value); clearField("reason"); }} error={errors.reason} data-testid="deactivation-reason" />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={submitting}>
              Keep my account
            </Button>
            <Button type="submit" variant="danger" loading={submitting} data-testid="deactivation-submit">
              Submit request
            </Button>
          </div>
        </form>
      </Dialog>
    </Card>
  );
}
