"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ShieldAlert, UserCheck, XCircle } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select, Textarea } from "@/components/ui/field";
import { Alert } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useApiForm } from "@/components/ui/use-api-form";

type Agent = { id: string; firstName: string; lastName: string; role: { name: string } };
type Ticket = { id: string; status: string; priority: string; assignedAgentId: string | null; resolutionNote: string | null };

const STATUSES = [
  ["OPEN", "Open"],
  ["IN_PROGRESS", "In progress"],
  ["AWAITING_CUSTOMER", "Awaiting customer"],
] as const;

export function TicketActions({ ticket, agents, me, canWrite, canAssign }: { ticket: Ticket; agents: Agent[]; me: string; canWrite: boolean; canAssign: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | "escalate" | "resolve" | "close">(null);
  const [note, setNote] = useState("");
  const form = useApiForm();
  const closed = ticket.status === "CLOSED";

  const patch = async (key: string, body: Record<string, unknown>, success: string) => {
    setBusy(key);
    try {
      await api(`/api/v1/support/tickets/${ticket.id}`, { method: "PATCH", body });
      toast({ tone: "success", title: success });
      router.refresh();
      return true;
    } catch (err) {
      toast({ tone: "error", title: "Couldn't update the ticket", description: err instanceof ApiError ? err.message : undefined });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const submitDialog = async () => {
    if (!dialog) return;
    const ok = await form.run(async () => {
      if (dialog === "escalate") {
        if (note.trim().length < 5) throw new ApiError(400, "VALIDATION_ERROR", "Explain why this needs escalation", { escalationReason: "Explain why this needs escalation (at least 5 characters)" });
        await api(`/api/v1/support/tickets/${ticket.id}`, { method: "PATCH", body: { status: "ESCALATED", escalationReason: note.trim() } });
      } else if (dialog === "resolve") {
        if (note.trim().length < 5) throw new ApiError(400, "VALIDATION_ERROR", "Add a resolution note", { resolutionNote: "Add a resolution note (at least 5 characters)" });
        await api(`/api/v1/support/tickets/${ticket.id}`, { method: "PATCH", body: { status: "RESOLVED", resolutionNote: note.trim() } });
      } else {
        await api(`/api/v1/support/tickets/${ticket.id}`, { method: "PATCH", body: { status: "CLOSED" } });
      }
      return true;
    });
    if (ok) {
      toast({ tone: "success", title: dialog === "escalate" ? "Ticket escalated" : dialog === "resolve" ? "Ticket resolved" : "Ticket closed", description: dialog === "resolve" ? "The customer has been notified." : undefined });
      setDialog(null);
      setNote("");
      router.refresh();
    }
  };

  if (!canWrite) return <p className="text-sm text-slate-500">You have read-only access to this ticket.</p>;

  return (
    <div className="space-y-4" data-testid="support-actions">
      <div className="space-y-2">
        <Select
          label="Assignee"
          value={ticket.assignedAgentId ?? ""}
          disabled={!canAssign || busy !== null}
          onChange={(e) => patch("assign", { assignedAgentId: e.target.value || null }, e.target.value ? "Ticket reassigned" : "Ticket unassigned")}
          data-testid="support-assignee"
        >
          <option value="">Unassigned</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.firstName} {a.lastName} {a.role.name === "ADMIN" ? "(admin)" : ""}
              {a.id === me ? " — you" : ""}
            </option>
          ))}
        </Select>
        {ticket.assignedAgentId !== me && (
          <Button variant="outline" size="sm" className="w-full" loading={busy === "me"} disabled={busy !== null} onClick={() => patch("me", { assignedAgentId: me }, "Assigned to you")} data-testid="support-assign-me">
            <UserCheck className="h-4 w-4" aria-hidden /> Assign to me
          </Button>
        )}
      </div>

      <Select label="Priority" value={ticket.priority} disabled={busy !== null} onChange={(e) => patch("priority", { priority: e.target.value }, "Priority updated")} data-testid="support-priority">
        {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((p) => (
          <option key={p} value={p}>
            {p.charAt(0) + p.slice(1).toLowerCase()}
          </option>
        ))}
      </Select>

      <Select
        label="Status"
        value={(STATUSES as readonly (readonly [string, string])[]).some(([s]) => s === ticket.status) ? ticket.status : ""}
        disabled={busy !== null}
        onChange={(e) => e.target.value && patch("status", { status: e.target.value }, "Status updated")}
        data-testid="support-status"
        hint={["ESCALATED", "RESOLVED", "CLOSED"].includes(ticket.status) ? `Currently ${ticket.status.toLowerCase()}. Choose a status to move it back into the queue.` : undefined}
      >
        {!(STATUSES as readonly (readonly [string, string])[]).some(([s]) => s === ticket.status) && <option value="">Change status…</option>}
        {STATUSES.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </Select>

      <div className="grid gap-2">
        {ticket.status !== "ESCALATED" && !closed && (
          <Button variant="outline" onClick={() => (setDialog("escalate"), setNote(""))} data-testid="support-escalate">
            <ShieldAlert className="h-4 w-4 text-red-600" aria-hidden /> Escalate
          </Button>
        )}
        {ticket.status !== "RESOLVED" && !closed && (
          <Button onClick={() => (setDialog("resolve"), setNote(ticket.resolutionNote ?? ""))} data-testid="support-resolve">
            <CheckCircle2 className="h-4 w-4" aria-hidden /> Resolve
          </Button>
        )}
        {!closed && (
          <Button variant="ghost" onClick={() => setDialog("close")} data-testid="support-close">
            <XCircle className="h-4 w-4" aria-hidden /> Close ticket
          </Button>
        )}
      </div>

      <Dialog
        open={dialog !== null}
        onClose={() => setDialog(null)}
        title={dialog === "escalate" ? "Escalate ticket" : dialog === "resolve" ? "Resolve ticket" : "Close ticket"}
        description={
          dialog === "escalate"
            ? "Escalated tickets are raised to at least high priority. The reason is saved as an internal note."
            : dialog === "resolve"
              ? "The resolution note is sent to the customer, who can then rate the support they received."
              : "Closed tickets can still be reopened by the customer within 14 days."
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button variant={dialog === "escalate" ? "danger" : dialog === "close" ? "secondary" : "primary"} loading={form.submitting} onClick={submitDialog} data-testid="support-dialog-confirm">
              {dialog === "escalate" ? "Escalate" : dialog === "resolve" ? "Resolve and notify" : "Close ticket"}
            </Button>
          </>
        }
      >
        {form.formError && !Object.values(form.errors).some(Boolean) && (
          <Alert tone="error" className="mb-3">
            {form.formError}
          </Alert>
        )}
        {dialog === "escalate" && (
          <Textarea label="Reason for escalation" required value={note} onChange={(e) => (setNote(e.target.value), form.clearField("escalationReason"))} error={form.errors.escalationReason} maxLength={1000} data-testid="support-escalation-reason" />
        )}
        {dialog === "resolve" && (
          <Textarea label="Resolution note" required value={note} onChange={(e) => (setNote(e.target.value), form.clearField("resolutionNote"))} error={form.errors.resolutionNote} maxLength={2000} placeholder="Summarise what was done to resolve the issue" data-testid="support-resolution-note" />
        )}
        {dialog === "close" && <p className="text-sm text-slate-600">Close this ticket without sending a resolution message?</p>}
      </Dialog>
    </div>
  );
}
