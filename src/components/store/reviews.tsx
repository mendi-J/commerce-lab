"use client";

import { TimeAgo } from "@/components/ui/time-ago";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Flag, MessageSquare, Star } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import { Alert, EmptyState, Skeleton, Stars } from "@/components/ui/misc";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { useApiForm } from "@/components/ui/use-api-form";
import { cn } from "@/lib/cn";

type Review = { id: string; rating: number; title: string; body: string; author: string; authorId: string; isVerifiedPurchase: boolean; createdAt: string; editedAt: string | null };
type Eligibility = { canReview: boolean; reason: string | null; existingReviewId: string | null };

export function Reviews({ slug, rating, reviewCount, distribution, eligibility, signedIn, viewerId }: { slug: string; rating: number; reviewCount: number; distribution: { rating: number; count: number }[]; eligibility: Eligibility; signedIn: boolean; viewerId?: string }) {
  const [items, setItems] = useState<Review[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("newest");
  const [filter, setFilter] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [writing, setWriting] = useState<Review | "new" | null>(null);
  const [reporting, setReporting] = useState<Review | null>(null);

  // Bumping reloadKey refetches (retry, or after writing a review).
  const [reloadKey, setReloadKey] = useState(0);
  const load = useCallback(() => setReloadKey((k) => k + 1), []);
  useEffect(() => {
    let cancelled = false;
    const qs = new URLSearchParams({ page: String(page), pageSize: "5", sort, ...(filter ? { rating: String(filter) } : {}) });
    api<{ items: Review[]; total: number }>(`/api/v1/products/${slug}/reviews?${qs}`)
      .then((d) => {
        if (cancelled) return;
        setError(null);
        setItems(d.items);
        setTotal(d.total);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "Couldn't load reviews");
      });
    return () => {
      cancelled = true;
    };
  }, [slug, page, sort, filter, reloadKey]);

  const max = Math.max(1, ...distribution.map((d) => d.count));
  return (
    <section id="reviews" className="mt-12" aria-labelledby="reviews-heading">
      <h2 id="reviews-heading" className="text-xl font-semibold tracking-tight">Customer reviews</h2>
      <div className="mt-4 grid gap-8 lg:grid-cols-[280px_1fr]">
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <span className="text-4xl font-semibold">{rating.toFixed(1)}</span>
            <div>
              <Stars value={rating} size="md" />
              <p className="text-sm text-slate-500">{reviewCount} review{reviewCount === 1 ? "" : "s"}</p>
            </div>
          </div>
          <ul className="space-y-1.5">
            {distribution.map((d) => (
              <li key={d.rating}>
                <button type="button" onClick={() => { setFilter(filter === d.rating ? null : d.rating); setPage(1); }} className={cn("flex w-full items-center gap-2 rounded px-1 text-sm hover:bg-slate-100", filter === d.rating && "bg-brand-50")}>
                  <span className="w-6 text-slate-600">{d.rating}★</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
                    <span className="block h-full rounded-full bg-amber-400" style={{ width: `${(d.count / max) * 100}%` }} />
                  </span>
                  <span className="w-6 text-right text-slate-500">{d.count}</span>
                </button>
              </li>
            ))}
          </ul>
          {eligibility.canReview ? (
            <Button onClick={() => setWriting("new")} className="w-full" data-testid="write-review">
              <MessageSquare className="h-4 w-4" /> Write a review
            </Button>
          ) : (
            <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">
              {signedIn ? eligibility.reason : <><Link href={`/login?next=/products/${slug}`} className="font-medium text-brand-700 hover:underline">Sign in</Link> to review products you&apos;ve received.</>}
            </p>
          )}
        </div>
        <div>
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm text-slate-500">{filter ? `${filter}-star reviews` : "All reviews"}</p>
            <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} aria-label="Sort reviews" className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-sm">
              <option value="newest">Newest</option>
              <option value="highest">Highest rated</option>
              <option value="lowest">Lowest rated</option>
            </select>
          </div>
          {error && <Alert tone="error" title="Couldn't load reviews" action={<Button size="sm" variant="outline" onClick={load}>Retry</Button>}>{error}</Alert>}
          {!items && !error && <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>}
          {items && items.length === 0 && <EmptyState icon={Star} title="No reviews yet" description="Reviews from verified buyers will appear here." className="rounded-xl border border-dashed border-slate-300" />}
          <ul className="divide-y divide-slate-100">
            {items?.map((r) => (
              <li key={r.id} className="py-4" data-testid="review">
                <div className="flex items-center gap-2">
                  <Stars value={r.rating} />
                  <p className="font-medium text-slate-900">{r.title}</p>
                </div>
                <p className="mt-1 text-sm text-slate-700">{r.body}</p>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span>{r.author}</span>
                  {r.isVerifiedPurchase && <span className="inline-flex items-center gap-1 text-emerald-700"><BadgeCheck className="h-3.5 w-3.5" /> Verified purchase</span>}
                  <span><TimeAgo date={r.createdAt} />{r.editedAt ? " · edited" : ""}</span>
                  {viewerId === r.authorId ? (
                    <button type="button" onClick={() => setWriting(r)} className="font-medium text-brand-700 hover:underline">Edit</button>
                  ) : signedIn ? (
                    <button type="button" onClick={() => setReporting(r)} className="inline-flex items-center gap-1 hover:text-red-600"><Flag className="h-3 w-3" /> Report</button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          {total > 5 && (
            <div className="flex items-center justify-between pt-2 text-sm">
              <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
              <span className="text-slate-500">Page {page} of {Math.ceil(total / 5)}</span>
              <Button variant="outline" size="sm" disabled={page * 5 >= total} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          )}
        </div>
      </div>
      {writing && <ReviewForm slug={slug} existing={writing === "new" ? null : writing} onClose={() => setWriting(null)} onSaved={() => { setWriting(null); load(); }} />}
      {reporting && <ReportForm review={reporting} onClose={() => setReporting(null)} />}
    </section>
  );
}

function ReviewForm({ slug, existing, onClose, onSaved }: { slug: string; existing: Review | null; onClose: () => void; onSaved: () => void }) {
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [title, setTitle] = useState(existing?.title ?? "");
  const [body, setBody] = useState(existing?.body ?? "");
  const { errors, formError, submitting, run } = useApiForm();
  const toast = useToast();
  const router = useRouter();
  const submit = () =>
    run(async () => {
      if (existing) await api(`/api/v1/reviews/${existing.id}`, { method: "PUT", body: { rating, title, body } });
      else await api(`/api/v1/products/${slug}/reviews`, { body: { rating, title, body } });
      toast({ tone: "success", title: existing ? "Review updated" : "Thanks for your review!" });
      router.refresh();
      onSaved();
    });
  return (
    <Dialog open onClose={onClose} title={existing ? "Edit your review" : "Write a review"} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={submitting} data-testid="submit-review">{existing ? "Save changes" : "Submit review"}</Button></>}>
      <div className="space-y-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        <div>
          <p className="mb-1.5 text-sm font-medium text-slate-700">Your rating</p>
          <div className="flex gap-1" role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => setRating(n)}>
                <Star className={cn("h-7 w-7", n <= rating ? "fill-amber-400 text-amber-400" : "text-slate-300")} />
              </button>
            ))}
          </div>
          {errors.rating && <p className="mt-1 text-xs font-medium text-red-600">{errors.rating}</p>}
        </div>
        <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} error={errors.title} maxLength={100} />
        <Textarea label="Your review" value={body} onChange={(e) => setBody(e.target.value)} error={errors.body} maxLength={2000} hint="What did you like or dislike? How did you use it?" />
      </div>
    </Dialog>
  );
}

function ReportForm({ review, onClose }: { review: Review; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const { errors, formError, submitting, run } = useApiForm();
  const toast = useToast();
  const submit = () =>
    run(async () => {
      await api(`/api/v1/reviews/${review.id}/report`, { body: { reason } });
      toast({ tone: "success", title: "Review reported", description: "Our team will take a look." });
      onClose();
    });
  return (
    <Dialog open onClose={onClose} title="Report review" description={`“${review.title}” by ${review.author}`} size="sm" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="danger" onClick={submit} loading={submitting}>Report</Button></>}>
      {formError && <Alert tone="error" className="mb-3">{formError}</Alert>}
      <Textarea label="What's wrong with this review?" value={reason} onChange={(e) => setReason(e.target.value)} error={errors.reason} rows={3} />
    </Dialog>
  );
}
