import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, Flag } from "lucide-react";
import type { ReviewStatus } from "@prisma/client";
import { requireStaff } from "@/lib/auth/guards";
import { formatDateTime, titleCase } from "@/lib/format";
import { moderationQueue } from "@/server/reviews";
import { reviewQueueCounts } from "@/server/admin/queues";
import { Badge, Card, EmptyState, PageHeader, Stars } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";
import { ActionButton } from "@/components/admin/action-button";
import { FilterBar, FilterSearch } from "@/components/admin/filter-bar";
import { QuickFilters, hrefWith, sp } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Reviews" };
const STATUSES: ReviewStatus[] = ["PUBLISHED", "PENDING", "HIDDEN", "REJECTED"];

export default async function ReviewsPage({ searchParams }: PageProps<"/admin/reviews">) {
  await requireStaff("reviews.moderate", "/admin/reviews");
  const q = await searchParams;
  const params = { q: sp(q.q), status: sp(q.status), reported: sp(q.reported), page: sp(q.page) };
  const status = STATUSES.find((s) => s === params.status);
  const [data, counts] = await Promise.all([
    moderationQueue({ q: params.q || undefined, status, reported: params.reported === "true", page: Math.max(1, Number(params.page) || 1), pageSize: 15 }),
    reviewQueueCounts(),
  ]);
  const active = params.reported === "true" ? "reported" : params.status;
  return (
    <>
      <PageHeader title="Reviews" description="Moderate product reviews. Reviews reported three times are hidden automatically until checked." />
      <QuickFilters
        active={active}
        items={[
          { value: "", label: "All", href: hrefWith("/admin/reviews", { q: params.q }) },
          { value: "reported", label: "Reported", count: counts.reported, href: hrefWith("/admin/reviews", { q: params.q, reported: "true" }) },
          { value: "PENDING", label: "Pending", count: counts.pending, href: hrefWith("/admin/reviews", { q: params.q, status: "PENDING" }) },
          { value: "PUBLISHED", label: "Published", href: hrefWith("/admin/reviews", { q: params.q, status: "PUBLISHED" }) },
          { value: "HIDDEN", label: "Hidden", count: counts.hidden, href: hrefWith("/admin/reviews", { q: params.q, status: "HIDDEN" }) },
          { value: "REJECTED", label: "Rejected", href: hrefWith("/admin/reviews", { q: params.q, status: "REJECTED" }) },
        ]}
      />
      <div className="mb-4">
        <FilterBar action="/admin/reviews" keep={[...(params.status ? [["status", params.status] as [string, string]] : []), ...(params.reported ? [["reported", "true"] as [string, string]] : [])]}>
          <FilterSearch defaultValue={params.q} placeholder="Review text or product name" />
        </FilterBar>
      </div>
      {data.items.length === 0 ? (
        <Card><EmptyState icon={BadgeCheck} title="Nothing to moderate" description="No reviews match these filters." /></Card>
      ) : (
        <ul className="space-y-3" data-testid="reviews-list">
          {data.items.map((r) => {
            const path = `/api/v1/admin/reviews/${r.id}`;
            return (
              <li key={r.id}>
                <Card className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Stars value={r.rating} />
                        <StatusBadge status={r.status} />
                        {r.isVerifiedPurchase && <Badge tone="green"><BadgeCheck className="h-3 w-3" /> Verified purchase</Badge>}
                        {r.reportCount > 0 && <Badge tone="red"><Flag className="h-3 w-3" /> {r.reportCount} report{r.reportCount === 1 ? "" : "s"}</Badge>}
                      </div>
                      <p className="mt-2 font-medium text-slate-900">{r.title}</p>
                      <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{r.body}</p>
                      <p className="mt-2 text-xs text-slate-500">
                        {r.user.firstName} {r.user.lastName} ({r.user.email}) on{" "}
                        <Link href={`/products/${r.product.slug}`} target="_blank" className="text-brand-700 hover:underline">{r.product.name}</Link> · {formatDateTime(r.createdAt)}
                        {r.editedAt && " · edited"}
                      </p>
                      {r.reports.length > 0 && (
                        <ul className="mt-3 space-y-1 rounded-lg bg-red-50 p-3 text-xs text-red-900">
                          {r.reports.map((rep, i) => <li key={i}>Reported {formatDateTime(rep.createdAt)}: {titleCase(rep.reason)}</li>)}
                        </ul>
                      )}
                      {r.moderationNote && <p className="mt-2 text-xs text-slate-500">Moderator note: {r.moderationNote}</p>}
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-1.5">
                      {r.status !== "PUBLISHED" && <ActionButton label="Publish" variant="primary" path={path} method="PATCH" body={{ status: "PUBLISHED" }} success="Review published" testId="review-publish" confirm={{ title: "Publish this review?", description: "It becomes visible on the product page and any reports are cleared." }} />}
                      {r.status === "PUBLISHED" && r.reportCount > 0 && <ActionButton label="Keep published" path={path} method="PATCH" body={{ status: "PUBLISHED" }} success="Reports dismissed" testId="review-dismiss-reports" />}
                      {r.status !== "HIDDEN" && <ActionButton label="Hide" path={path} method="PATCH" body={{ status: "HIDDEN" }} success="Review hidden" testId="review-hide" note={{ name: "note", label: "Moderator note (optional)" }} confirm={{ title: "Hide this review?", description: "It is removed from the product page and the rating is recalculated." }} />}
                      {r.status !== "REJECTED" && <ActionButton label="Reject" variant="danger" path={path} method="PATCH" body={{ status: "REJECTED" }} success="Review rejected" testId="review-reject" note={{ name: "note", label: "Reason", required: true, placeholder: "e.g. Contains personal contact details" }} confirm={{ title: "Reject this review?", confirmLabel: "Reject", tone: "danger" }} />}
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/admin/reviews" params={params} />
    </>
  );
}
