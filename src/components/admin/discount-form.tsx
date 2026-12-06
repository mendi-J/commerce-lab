"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Megaphone, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/field";
import { Alert } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useApiForm } from "@/components/ui/use-api-form";
import { api } from "@/lib/client";

export type DiscountValue = {
  id?: string;
  code: string;
  description: string;
  type: "PERCENTAGE" | "FIXED";
  value: number;
  scope: "ORDER" | "PRODUCT" | "CATEGORY";
  productId: string | null;
  categoryId: string | null;
  minPurchase: number;
  maxDiscount: number | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  startsAt: string;
  expiresAt: string | null;
  isActive: boolean;
  showAsBanner: boolean;
  bannerText: string | null;
};
type Options = { products: { id: string; name: string; sku: string }[]; categories: { id: string; name: string }[] };

/** ISO → value for <input type="datetime-local"> in the browser's timezone. */
const toLocal = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const str = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));
const num = (s: string) => (s.trim() === "" ? null : Number(s));

export function DiscountDialogButton({ initial, options }: { initial?: DiscountValue; options: Options }) {
  const router = useRouter();
  const toast = useToast();
  const { errors, formError, submitting, run, clearField } = useApiForm();
  const [open, setOpen] = useState(false);
  const fresh = () => ({
    code: initial?.code ?? "",
    description: initial?.description ?? "",
    type: initial?.type ?? "PERCENTAGE",
    value: str(initial?.value ?? 10),
    scope: initial?.scope ?? "ORDER",
    productId: initial?.productId ?? "",
    categoryId: initial?.categoryId ?? "",
    minPurchase: str(initial?.minPurchase ?? 0),
    maxDiscount: str(initial?.maxDiscount),
    usageLimit: str(initial?.usageLimit),
    perCustomerLimit: str(initial?.perCustomerLimit ?? 1),
    startsAt: toLocal(initial?.startsAt ?? null),
    expiresAt: toLocal(initial?.expiresAt ?? null),
    isActive: initial?.isActive ?? true,
    showAsBanner: initial?.showAsBanner ?? false,
    bannerText: initial?.bannerText ?? "",
  });
  const [f, setF] = useState(fresh);
  const set = (k: keyof ReturnType<typeof fresh>, v: string | boolean) => {
    setF((s) => ({ ...s, [k]: v }));
    clearField(k);
  };

  const submit = async () => {
    const body = {
      code: f.code,
      description: f.description,
      type: f.type,
      value: num(f.value),
      scope: f.scope,
      productId: f.scope === "PRODUCT" ? f.productId || null : null,
      categoryId: f.scope === "CATEGORY" ? f.categoryId || null : null,
      minPurchase: num(f.minPurchase) ?? 0,
      maxDiscount: f.type === "PERCENTAGE" ? num(f.maxDiscount) : null,
      usageLimit: num(f.usageLimit),
      perCustomerLimit: num(f.perCustomerLimit),
      startsAt: f.startsAt ? new Date(f.startsAt).toISOString() : undefined,
      expiresAt: f.expiresAt ? new Date(f.expiresAt).toISOString() : null,
      isActive: f.isActive,
      showAsBanner: f.showAsBanner,
      bannerText: f.showAsBanner ? f.bannerText || null : f.bannerText || null,
    };
    const ok = await run(() => api(initial?.id ? `/api/v1/admin/discounts/${initial.id}` : "/api/v1/admin/discounts", { method: initial?.id ? "PUT" : "POST", body }));
    if (ok) {
      toast({ tone: "success", title: initial?.id ? `${f.code.toUpperCase()} updated` : `${f.code.toUpperCase()} created` });
      setOpen(false);
      router.refresh();
    }
  };

  return (
    <>
      {initial?.id ? (
        <Button variant="ghost" size="sm" onClick={() => { setF(fresh()); setOpen(true); }} aria-label={`Edit ${initial.code}`} data-testid="discount-edit"><Pencil className="h-4 w-4" /></Button>
      ) : (
        <Button onClick={() => { setF(fresh()); setOpen(true); }} data-testid="discount-new"><Plus className="h-4 w-4" /> New discount code</Button>
      )}
      <Dialog
        open={open}
        onClose={() => !submitting && setOpen(false)}
        size="lg"
        title={initial?.id ? `Edit ${initial.code}` : "New discount code"}
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={submitting}>Cancel</Button>
            <Button onClick={submit} loading={submitting} data-testid="discount-form-submit">{initial?.id ? "Save changes" : "Create code"}</Button>
          </>
        }
      >
        <form className="grid gap-4 sm:grid-cols-2" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
          {formError && <Alert tone="error" className="sm:col-span-2">{formError}</Alert>}
          <Input label="Code" required value={f.code} onChange={(e) => set("code", e.target.value.toUpperCase())} error={errors.code} hint="Customers type this at checkout" data-testid="discount-code" />
          <Input label="Description" required value={f.description} onChange={(e) => set("description", e.target.value)} error={errors.description} data-testid="discount-description" />
          <Select label="Discount type" value={f.type} onChange={(e) => set("type", e.target.value)} error={errors.type} data-testid="discount-type">
            <option value="PERCENTAGE">Percentage off</option>
            <option value="FIXED">Fixed amount off (₦)</option>
          </Select>
          <Input label={f.type === "PERCENTAGE" ? "Percentage (%)" : "Amount (₦)"} type="number" min={1} max={f.type === "PERCENTAGE" ? 100 : undefined} required value={f.value} onChange={(e) => set("value", e.target.value)} error={errors.value} data-testid="discount-value" />
          <Select label="Applies to" value={f.scope} onChange={(e) => set("scope", e.target.value)} error={errors.scope} data-testid="discount-scope">
            <option value="ORDER">Whole order</option>
            <option value="PRODUCT">One product</option>
            <option value="CATEGORY">One category</option>
          </Select>
          {f.scope === "PRODUCT" ? (
            <Select label="Product" required value={f.productId} onChange={(e) => set("productId", e.target.value)} error={errors.productId} data-testid="discount-product">
              <option value="">Choose a product…</option>
              {options.products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
            </Select>
          ) : f.scope === "CATEGORY" ? (
            <Select label="Category" required value={f.categoryId} onChange={(e) => set("categoryId", e.target.value)} error={errors.categoryId} data-testid="discount-category">
              <option value="">Choose a category…</option>
              {options.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          ) : (
            <div />
          )}
          <Input label="Minimum purchase (₦)" type="number" min={0} value={f.minPurchase} onChange={(e) => set("minPurchase", e.target.value)} error={errors.minPurchase} />
          {f.type === "PERCENTAGE" ? <Input label="Maximum discount (₦)" type="number" min={1} value={f.maxDiscount} onChange={(e) => set("maxDiscount", e.target.value)} error={errors.maxDiscount} hint="Optional cap" /> : <div />}
          <Input label="Total uses allowed" type="number" min={1} value={f.usageLimit} onChange={(e) => set("usageLimit", e.target.value)} error={errors.usageLimit} hint="Blank for unlimited" />
          <Input label="Uses per customer" type="number" min={1} value={f.perCustomerLimit} onChange={(e) => set("perCustomerLimit", e.target.value)} error={errors.perCustomerLimit} hint="Blank for unlimited" />
          <Input label="Starts" type="datetime-local" value={f.startsAt} onChange={(e) => set("startsAt", e.target.value)} error={errors.startsAt} hint="Blank to start now" />
          <Input label="Expires" type="datetime-local" value={f.expiresAt} onChange={(e) => set("expiresAt", e.target.value)} error={errors.expiresAt} hint="Blank for no expiry" />
          <Checkbox className="sm:col-span-2" label="Active (customers can redeem it)" checked={f.isActive} onChange={(e) => set("isActive", e.target.checked)} />
          <Checkbox className="sm:col-span-2" label="Show as a promotional banner on the storefront" checked={f.showAsBanner} onChange={(e) => set("showAsBanner", e.target.checked)} />
          {f.showAsBanner && <Input className="sm:col-span-2" label="Banner text" required value={f.bannerText} onChange={(e) => set("bannerText", e.target.value)} error={errors.bannerText} placeholder="e.g. 15% off all phones this week with PHONES15" data-testid="discount-banner-text" />}
        </form>
      </Dialog>
    </>
  );
}

export function AnnouncementButton() {
  const router = useRouter();
  const toast = useToast();
  const { errors, formError, submitting, run, clearField } = useApiForm();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: "", body: "", link: "" });
  const submit = async () => {
    const res = await run(() => api<{ recipients: number }>("/api/v1/admin/announcements", { body: f }));
    if (res) {
      toast({ tone: "success", title: "Announcement sent", description: `Delivered to ${res.recipients} customers who allow promotional notifications.` });
      setOpen(false);
      setF({ title: "", body: "", link: "" });
      router.refresh();
    }
  };
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} data-testid="announcement-open"><Megaphone className="h-4 w-4" /> Send announcement</Button>
      <Dialog
        open={open}
        onClose={() => !submitting && setOpen(false)}
        title="Send promotional announcement"
        description="Appears in the notification centre of active customers who haven't turned off promotions."
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={submitting}>Cancel</Button>
            <Button onClick={submit} loading={submitting} data-testid="announcement-submit">Send</Button>
          </>
        }
      >
        <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
          {formError && <Alert tone="error">{formError}</Alert>}
          <Input label="Title" required maxLength={80} value={f.title} onChange={(e) => { setF({ ...f, title: e.target.value }); clearField("title"); }} error={errors.title} data-testid="announcement-title" />
          <Textarea label="Message" required rows={3} maxLength={300} value={f.body} onChange={(e) => { setF({ ...f, body: e.target.value }); clearField("body"); }} error={errors.body} hint={`${f.body.length}/300`} data-testid="announcement-body" />
          <Input label="Link (optional)" placeholder="/products?sort=discount" value={f.link} onChange={(e) => { setF({ ...f, link: e.target.value }); clearField("link"); }} error={errors.link} hint="A page on this site" />
        </form>
      </Dialog>
    </>
  );
}
