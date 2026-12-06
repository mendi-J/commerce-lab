import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth/guards";
import { formatDate, formatNaira } from "@/lib/format";
import { adminListDiscounts, catalogOptions } from "@/server/admin/catalog";
import { Badge, PageHeader, Table, Td, Th, type Tone } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { ActionButton } from "@/components/admin/action-button";
import { AnnouncementButton, DiscountDialogButton } from "@/components/admin/discount-form";
import { FilterBar, FilterSearch } from "@/components/admin/filter-bar";
import { EmptyRow, QuickFilters, TableCard, hrefWith, sp } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Promotions" };

const STATE: Record<string, [string, Tone]> = { ACTIVE: ["Active", "green"], SCHEDULED: ["Scheduled", "blue"], INACTIVE: ["Inactive", "slate"], EXPIRED: ["Expired", "amber"] };

export default async function DiscountsPage({ searchParams }: PageProps<"/admin/discounts">) {
  await requireStaff("discounts.write", "/admin/discounts");
  const q = await searchParams;
  const params = { q: sp(q.q), status: sp(q.status), page: sp(q.page) };
  const [data, options] = await Promise.all([adminListDiscounts(Object.fromEntries(Object.entries(params).filter(([, v]) => v))), catalogOptions()]);
  const c = data.counts;
  return (
    <>
      <PageHeader
        title="Promotions"
        description={`${data.usage.redemptions.toLocaleString("en-NG")} redemptions worth ${formatNaira(data.usage.discounted)} in discounts · ${c.banners} live banner${c.banners === 1 ? "" : "s"}`}
        actions={<><AnnouncementButton /><DiscountDialogButton options={options} /></>}
      />
      <QuickFilters
        active={params.status}
        items={[
          { value: "", label: "All", count: c.ACTIVE + c.SCHEDULED + c.INACTIVE + c.EXPIRED },
          { value: "active", label: "Active", count: c.ACTIVE },
          { value: "scheduled", label: "Scheduled", count: c.SCHEDULED },
          { value: "inactive", label: "Inactive", count: c.INACTIVE },
          { value: "expired", label: "Expired", count: c.EXPIRED },
        ].map((i) => ({ ...i, href: hrefWith("/admin/discounts", { ...params, status: i.value, page: undefined }) }))}
      />
      <TableCard footer={<Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/admin/discounts" params={params} />}>
        <div className="border-b border-slate-100 p-4">
          <FilterBar action="/admin/discounts" keep={params.status ? [["status", params.status]] : []}>
            <FilterSearch defaultValue={params.q} placeholder="Code or description" />
          </FilterBar>
        </div>
        <Table>
          <thead>
            <tr><Th>Code</Th><Th>Discount</Th><Th>Applies to</Th><Th>Conditions</Th><Th className="text-right">Used</Th><Th>Validity</Th><Th>State</Th><Th className="text-right">Actions</Th></tr>
          </thead>
          <tbody data-testid="discounts-table">
            {data.items.length === 0 && <EmptyRow colSpan={8} />}
            {data.items.map((d) => {
              const [label, tone] = STATE[d.state];
              return (
                <tr key={d.id} className="hover:bg-slate-50">
                  <Td>
                    <p className="font-mono font-semibold text-slate-900">{d.code}</p>
                    <p className="line-clamp-1 text-xs text-slate-500">{d.description}</p>
                    {d.showAsBanner && <Badge tone="violet" className="mt-1">Banner</Badge>}
                  </Td>
                  <Td className="whitespace-nowrap font-medium">{d.type === "PERCENTAGE" ? `${d.value}% off` : `${formatNaira(d.value)} off`}{d.maxDiscount ? <span className="block text-xs font-normal text-slate-500">max {formatNaira(d.maxDiscount)}</span> : null}</Td>
                  <Td className="text-sm">{d.scope === "ORDER" ? "Whole order" : d.scope === "PRODUCT" ? d.product?.name ?? "Product" : d.category?.name ?? "Category"}</Td>
                  <Td className="text-xs text-slate-600">
                    {d.minPurchase ? <p>Min. {formatNaira(d.minPurchase)}</p> : <p>No minimum</p>}
                    {d.perCustomerLimit ? <p>{d.perCustomerLimit}× per customer</p> : null}
                  </Td>
                  <Td className="text-right tabular-nums">{d.usedCount}{d.usageLimit ? <span className="text-slate-400"> / {d.usageLimit}</span> : null}</Td>
                  <Td className="whitespace-nowrap text-xs">{formatDate(d.startsAt)} → {d.expiresAt ? formatDate(d.expiresAt) : "no expiry"}</Td>
                  <Td><Badge tone={tone}>{label}</Badge></Td>
                  <Td>
                    <div className="flex items-center justify-end gap-1">
                      <DiscountDialogButton options={options} initial={{ ...d, startsAt: d.startsAt.toISOString(), expiresAt: d.expiresAt?.toISOString() ?? null }} />
                      <ActionButton label={d.isActive ? "Deactivate" : "Activate"} variant="ghost" path={`/api/v1/admin/discounts/${d.id}/status`} body={{ isActive: !d.isActive }} success={d.isActive ? `${d.code} deactivated` : `${d.code} activated`} testId="discount-toggle" />
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </TableCard>
    </>
  );
}
