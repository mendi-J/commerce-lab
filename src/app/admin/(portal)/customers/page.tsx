import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { requireStaff } from "@/lib/auth/guards";
import { formatDate, formatNaira, timeAgo } from "@/lib/format";
import { listCustomers } from "@/server/admin/customers";
import { PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";
import { FilterBar, FilterSearch, FilterSelect } from "@/components/admin/filter-bar";
import { EmptyRow, QuickFilters, TableCard, hrefWith, sp } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Customers" };

const STATUSES = [
  { value: "", label: "All" },
  { value: "ACTIVE", label: "Active" },
  { value: "DEACTIVATION_REQUESTED", label: "Deactivation requested" },
  { value: "SUSPENDED", label: "Suspended" },
  { value: "DEACTIVATED", label: "Deactivated" },
] as const;

export default async function CustomersPage({ searchParams }: PageProps<"/admin/customers">) {
  await requireStaff("customers.read", "/admin/customers");
  const q = await searchParams;
  const params = { q: sp(q.q), status: sp(q.status), verified: sp(q.verified), sort: sp(q.sort), page: sp(q.page) };
  const data = await listCustomers(Object.fromEntries(Object.entries(params).filter(([, v]) => v)));
  const all = Object.values(data.statusCounts).reduce((a, b) => a + (b ?? 0), 0);
  return (
    <>
      <PageHeader title="Customers" description="Registered shoppers, their activity and account status." />
      <QuickFilters
        active={params.status}
        testId="customer-status-tabs"
        items={STATUSES.map((s) => ({ value: s.value, label: s.label, href: hrefWith("/admin/customers", { ...params, status: s.value, page: undefined }), count: s.value ? (data.statusCounts[s.value] ?? 0) : all }))}
      />
      <TableCard footer={<Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/admin/customers" params={params} />}>
        <div className="border-b border-slate-100 p-4">
          <FilterBar action="/admin/customers" keep={params.status ? [["status", params.status]] : []}>
            <FilterSearch defaultValue={params.q} placeholder="Name, email or phone" />
            <FilterSelect name="verified" label="Email" defaultValue={params.verified} options={[{ value: "yes", label: "Verified" }, { value: "no", label: "Unverified" }]} />
            <FilterSelect name="sort" label="Sort" defaultValue={params.sort} all={null} options={[{ value: "newest", label: "Newest first" }, { value: "oldest", label: "Oldest first" }, { value: "spend", label: "Highest spend" }]} />
          </FilterBar>
        </div>
        <Table>
          <thead>
            <tr><Th>Customer</Th><Th>Phone</Th><Th>Joined</Th><Th className="text-right">Orders</Th><Th className="text-right">Total spent</Th><Th>Status</Th><Th>Last sign-in</Th></tr>
          </thead>
          <tbody data-testid="customers-table">
            {data.items.length === 0 && <EmptyRow colSpan={7} />}
            {data.items.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50">
                <Td>
                  <Link href={`/admin/customers/${c.id}`} className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-100 text-xs font-semibold text-brand-800">
                      {c.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={c.avatarUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        c.name.split(" ").map((n) => n[0]).join("").slice(0, 2)
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1 font-medium text-slate-900 hover:underline">
                        {c.name}
                        {c.emailVerified && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-label="Email verified" />}
                      </span>
                      <span className="block truncate text-xs text-slate-500">{c.email}</span>
                    </span>
                  </Link>
                </Td>
                <Td className="whitespace-nowrap">{c.phone ?? "—"}</Td>
                <Td className="whitespace-nowrap">{formatDate(c.joinedAt)}</Td>
                <Td className="text-right tabular-nums">{c.orders}</Td>
                <Td className="text-right tabular-nums">{formatNaira(c.totalSpent)}</Td>
                <Td><StatusBadge status={c.status} /></Td>
                <Td className="whitespace-nowrap text-slate-500">{c.lastLoginAt ? timeAgo(c.lastLoginAt) : "Never"}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableCard>
    </>
  );
}
