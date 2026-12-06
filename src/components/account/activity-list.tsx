import { CheckCircle2, XCircle } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/misc";
import { actionLabel, deviceSummary } from "./constants";

export type ActivityItem = { id: string; action: string; entityType: string; result: "SUCCESS" | "FAILURE"; ipAddress: string | null; userAgent: string | null; createdAt: Date | string; metadata: unknown };

function detail(a: ActivityItem) {
  const m = (a.metadata ?? {}) as Record<string, unknown>;
  if (a.action === "auth.login" && a.result === "FAILURE") return m.reason === "bad_password" ? "Incorrect password" : m.reason === "locked" ? "Account temporarily locked" : String(m.reason ?? "").replace(/_/g, " ");
  if (a.action === "auth.login" && m.rememberMe) return "Remember me enabled";
  if (typeof m.reference === "string") return m.reference;
  if (a.action === "account.email_changed" && typeof m.to === "string") return `New email: ${m.to}`;
  if (a.action.startsWith("onboarding.step") && typeof m.key === "string") return `Step ${m.step}: ${m.key.replace(/_/g, " ")}`;
  return null;
}

export function ActivityList({ items }: { items: ActivityItem[] }) {
  return (
    <ul className="divide-y divide-slate-100" data-testid="activity-list">
      {items.map((a) => {
        const ok = a.result === "SUCCESS";
        const d = detail(a);
        return (
          <li key={a.id} className="flex flex-wrap items-start gap-3 px-5 py-3.5" data-testid="activity-row">
            {ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden /> : <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden />}
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900">
                {actionLabel(a.action)}
                <Badge tone={ok ? "green" : "red"}>{ok ? "Success" : "Failed"}</Badge>
              </p>
              {d && <p className="text-sm text-slate-600">{d}</p>}
              <p className="mt-0.5 text-xs text-slate-500">
                {deviceSummary(a.userAgent)} · {a.ipAddress ?? "Unknown IP"}
              </p>
            </div>
            <time className="text-xs text-slate-500" dateTime={new Date(a.createdAt).toISOString()}>
              {formatDateTime(a.createdAt)}
            </time>
          </li>
        );
      })}
    </ul>
  );
}
