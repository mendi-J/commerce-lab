import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth/guards";
import { AppError } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";
import { listAppLogs } from "@/server/admin/logs";
import { Alert, Badge, PageHeader, Table, Td, Th, type Tone } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { FilterBar, FilterDate, FilterSearch, FilterSelect } from "@/components/admin/filter-bar";
import { EmptyRow, JsonDetails, TableCard, hrefWith, sp } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Application logs" };
const LEVEL: Record<string, Tone> = { DEBUG: "slate", INFO: "blue", WARN: "amber", ERROR: "red" };

export default async function AppLogsPage({ searchParams }: PageProps<"/admin/app-logs">) {
  await requireStaff("audit.read", "/admin/app-logs");
  const q = await searchParams;
  const params = { q: sp(q.q), level: sp(q.level), source: sp(q.source), requestId: sp(q.requestId), status: sp(q.status), from: sp(q.from), to: sp(q.to), page: sp(q.page) };
  let data: Awaited<ReturnType<typeof listAppLogs>> | null = null;
  let error: string | null = null;
  try {
    data = await listAppLogs(Object.fromEntries(Object.entries(params).filter(([, v]) => v)));
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    error = e.message;
  }
  const l = data?.last24h ?? {};
  return (
    <>
      <PageHeader title="Application logs" description="API requests, warnings and errors recorded by the server. Every response carries an x-request-id you can search for here." />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {(["INFO", "WARN", "ERROR", "DEBUG"] as const).map((lvl) => (
          <Link key={lvl} href={hrefWith("/admin/app-logs", { level: lvl })} className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm hover:bg-slate-50">
            <p className="text-xs text-slate-500">{lvl} · last 24h</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{(l[lvl] ?? 0).toLocaleString("en-NG")}</p>
          </Link>
        ))}
      </div>
      <TableCard footer={data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/admin/app-logs" params={params} />}>
        <div className="border-b border-slate-100 p-4">
          <FilterBar action="/admin/app-logs">
            <FilterSearch defaultValue={params.q} placeholder="Message or path" />
            <FilterSearch name="requestId" label="Request ID" defaultValue={params.requestId} placeholder="req_…" className="min-w-[180px] flex-none" />
            <FilterSelect name="level" label="Level" defaultValue={params.level} options={["DEBUG", "INFO", "WARN", "ERROR"].map((v) => ({ value: v, label: v }))} />
            <FilterSelect name="status" label="HTTP status" defaultValue={params.status} options={[{ value: "2xx", label: "2xx" }, { value: "4xx", label: "4xx" }, { value: "5xx", label: "5xx" }]} />
            <FilterSelect name="source" label="Source" defaultValue={params.source} options={(data?.sources ?? []).map((s) => ({ value: s, label: s }))} />
            <FilterDate name="from" label="From" defaultValue={params.from} />
            <FilterDate name="to" label="To" defaultValue={params.to} />
          </FilterBar>
        </div>
        {error && <Alert tone="error" className="m-4">{error}</Alert>}
        <Table>
          <thead>
            <tr><Th>When</Th><Th>Level</Th><Th>Message</Th><Th className="text-right">Status</Th><Th className="text-right">Duration</Th><Th>Request ID</Th><Th>Context</Th></tr>
          </thead>
          <tbody data-testid="app-logs-table">
            {data?.items.length === 0 && <EmptyRow colSpan={7} />}
            {data?.items.map((g) => (
              <tr key={g.id} className="align-top">
                <Td className="whitespace-nowrap text-xs">{formatDateTime(g.createdAt)}</Td>
                <Td><Badge tone={LEVEL[g.level] ?? "slate"}>{g.level}</Badge><span className="mt-0.5 block text-[10px] text-slate-400">{g.source}</span></Td>
                <Td className="max-w-[420px] break-words font-mono text-xs text-slate-800">{g.message}</Td>
                <Td className="text-right tabular-nums">{g.statusCode ?? "—"}</Td>
                <Td className="whitespace-nowrap text-right tabular-nums text-xs">{g.durationMs !== null ? `${g.durationMs} ms` : "—"}</Td>
                <Td className="font-mono text-[11px]">{g.requestId ? <Link href={hrefWith("/admin/app-logs", { requestId: g.requestId })} className="text-brand-700 hover:underline">{g.requestId}</Link> : "—"}</Td>
                <Td><JsonDetails value={g.context} summary="View" /></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableCard>
    </>
  );
}
