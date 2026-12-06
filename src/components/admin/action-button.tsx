"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/field";
import { Alert } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/client";

export type ActionButtonProps = {
  label: React.ReactNode;
  path: string;
  method?: "POST" | "PUT" | "PATCH" | "DELETE";
  body?: Record<string, unknown>;
  success: string;
  /** Ask before running. Omit to run immediately. */
  confirm?: { title: string; description?: React.ReactNode; confirmLabel?: string; tone?: "primary" | "danger" };
  /** Collect a free-text note in the confirm dialog and send it as `body[note.name]`. */
  note?: { name: string; label: string; required?: boolean; placeholder?: string; hint?: string };
  redirectTo?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  disabled?: boolean;
  testId?: string;
  className?: string;
};

/** A button that calls an admin API endpoint, optionally behind a confirm dialog, then refreshes the page. */
export function ActionButton({ label, path, method = "POST", body = {}, success, confirm, note, redirectTo, variant = "outline", size = "sm", disabled, testId, className }: ActionButtonProps) {
  const router = useRouter();
  const toast = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const showDialog = !!(confirm || note);

  const execute = async () => {
    if (submitting) return;
    if (note?.required && !text.trim()) {
      setErrors({ [note.name]: `${note.label} is required` });
      return;
    }
    setSubmitting(true);
    setFormError(null);
    setErrors({});
    try {
      await api(path, { method, body: { ...body, ...(note && text.trim() ? { [note.name]: text.trim() } : {}) } });
      toast({ tone: "success", title: success });
      setOpen(false);
      setText("");
      if (redirectTo) router.push(redirectTo);
      router.refresh();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Something went wrong. Please try again.";
      if (err instanceof ApiError) setErrors(err.fields);
      if (showDialog) setFormError(message);
      else toast({ tone: "error", title: "Action failed", description: message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Button type="button" variant={variant} size={size} disabled={disabled} loading={!showDialog && submitting} onClick={() => (showDialog ? setOpen(true) : execute())} data-testid={testId} className={className}>
        {label}
      </Button>
      {showDialog && (
        <Dialog
          open={open}
          onClose={() => !submitting && setOpen(false)}
          title={confirm?.title ?? (typeof label === "string" ? label : "Confirm")}
          description={confirm?.description}
          size="sm"
          footer={
            <>
              <Button variant="outline" onClick={() => setOpen(false)} disabled={submitting}>
                Cancel
              </Button>
              <Button variant={confirm?.tone ?? "primary"} onClick={execute} loading={submitting} data-testid={testId ? `${testId}-confirm` : undefined}>
                {confirm?.confirmLabel ?? "Confirm"}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            {formError && <Alert tone="error">{formError}</Alert>}
            {note && (
              <Textarea
                label={note.label}
                required={note.required}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={note.placeholder}
                hint={note.hint}
                error={errors[note.name]}
                rows={3}
                data-testid={testId ? `${testId}-note` : undefined}
              />
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
