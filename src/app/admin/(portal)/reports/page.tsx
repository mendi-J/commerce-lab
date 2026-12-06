import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth/guards";
import { AppError } from "@/lib/errors";
import { Alert, PageHeader } from "@/components/ui/misc";
import { cn } from "@/lib/cn";
import { ReportView } from "@/components/reports/report-view";
import { buildReport, isReportKey, REPORT_KEYS, REPORT_META, type Report, type ReportKey } from "@/server/reports";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  await requireStaff("reports.read", "/admin/reports");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
  const requested = one(sp.report) ?? "sales";
  const key: ReportKey = isReportKey(requested) ? requested : "sales";
  const from = one(sp.from);
  const to = one(sp.to);

  let report: Report | null = null;
  let error: string | null = null;
  try {
    report = await buildReport(key, { from, to });
  } catch (err) {
    if (!(err instanceof AppError)) throw err;
    error = Object.values((err.details?.fields as Record<string, string>) ?? {})[0] ?? err.message;
  }
  const qs = (k: ReportKey) => `/admin/reports?report=${k}${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`;

  return (
    <div>
      <PageHeader title="Reports" description="Operational reports computed from live data. Dates are in Lagos time; export any report as CSV or PDF." />
      <div className="grid gap-6 lg:grid-cols-[13rem_1fr]">
        <nav aria-label="Reports" className="lg:sticky lg:top-6 lg:self-start">
          <ul className="flex gap-1 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0" data-testid="report-picker">
            {REPORT_KEYS.map((k) => (
              <li key={k}>
                <Link
                  href={qs(k)}
                  aria-current={k === key ? "page" : undefined}
                  data-testid={`report-tab-${k}`}
                  className={cn("block whitespace-nowrap rounded-lg px-3 py-2 text-sm", k === key ? "bg-brand-50 font-medium text-brand-800 ring-1 ring-inset ring-brand-200" : "text-slate-600 hover:bg-white hover:text-slate-900")}
                >
                  {REPORT_META[k].title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <section aria-labelledby="report-title" className="min-w-0">
          <div className="mb-4">
            <h2 id="report-title" className="text-lg font-semibold text-slate-900">
              {REPORT_META[key].title} report
            </h2>
            <p className="text-sm text-slate-500">{REPORT_META[key].description}</p>
          </div>
          {error || !report ? (
            <Alert tone="error" title="Couldn't build this report" action={<Link className="text-sm font-medium underline" href={`/admin/reports?report=${key}`}>Reset dates</Link>}>
              {error}
            </Alert>
          ) : (
            <ReportView key={`${key}:${report.range.from}:${report.range.to}`} report={report} />
          )}
        </section>
      </div>
    </div>
  );
}
