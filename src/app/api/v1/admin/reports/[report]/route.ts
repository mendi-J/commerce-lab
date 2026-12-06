import { route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import { buildReport, isReportKey, toCsv, toPdf } from "@/server/reports";

/**
 * GET /api/v1/admin/reports/:report?from=YYYY-MM-DD&to=YYYY-MM-DD&format=json|csv|pdf
 * Dates are calendar days in Africa/Lagos; the default range is the last 30 days.
 */
export const GET = route<{ report: string }>(
  { auth: "required", permission: "reports.read", rateLimit: { name: "reports", limit: 60, windowSec: 60, by: "user" } },
  async (ctx) => {
    const key = ctx.params.report;
    if (!isReportKey(key)) throw notFound("Report");
    const format = ctx.query.format ?? "json";
    const report = await buildReport(key, { from: ctx.query.from || undefined, to: ctx.query.to || undefined });
    if (format === "json") return report;

    const fileBase = `commercelab-${key}-${report.range.from}-to-${report.range.to}`;
    await audit({ actor: ctx.actor, action: "report.exported", entityType: "Report", entityId: key, metadata: { format, ...report.range, rows: report.rows.length }, ip: ctx.ip, userAgent: ctx.userAgent });
    if (format === "csv") {
      return new Response(toCsv(report), {
        headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${fileBase}.csv"`, "cache-control": "no-store" },
      });
    }
    if (format === "pdf") {
      const pdf = await toPdf(report);
      return new Response(new Uint8Array(pdf), {
        headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${fileBase}.pdf"`, "cache-control": "no-store" },
      });
    }
    throw notFound("Export format");
  },
);
