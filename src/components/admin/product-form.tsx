"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/field";
import { Alert, Card, CardHeader } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useApiForm } from "@/components/ui/use-api-form";
import { api } from "@/lib/client";

export type ProductFormValue = {
  id?: string;
  name: string;
  sku: string;
  brand: string;
  categoryId: string;
  description: string;
  price: string;
  discountPrice: string;
  status: "ACTIVE" | "DRAFT" | "INACTIVE" | "ARCHIVED";
  isFeatured: boolean;
  images: { url: string; alt: string }[];
  specs: { key: string; value: string }[];
  initialStock: string;
  lowStockThreshold: string;
};

export function ProductForm({ initial, categories }: { initial: ProductFormValue; categories: { id: string; name: string; isActive: boolean }[] }) {
  const router = useRouter();
  const toast = useToast();
  const { errors, formError, submitting, run, clearField } = useApiForm();
  const [v, setV] = useState(initial);
  const [newImage, setNewImage] = useState("");
  const [imageError, setImageError] = useState<string | null>(null);
  const isNew = !initial.id;
  const set = <K extends keyof ProductFormValue>(k: K, val: ProductFormValue[K]) => {
    setV((s) => ({ ...s, [k]: val }));
    clearField(k);
  };

  const addImage = () => {
    const url = newImage.trim();
    try {
      const u = new URL(url);
      if (!/^https?:$/.test(u.protocol)) throw new Error();
    } catch {
      setImageError("Enter a full http(s) image URL");
      return;
    }
    if (v.images.length >= 8) {
      setImageError("Up to 8 images per product");
      return;
    }
    set("images", [...v.images, { url, alt: "" }]);
    setNewImage("");
    setImageError(null);
  };
  const moveImage = (i: number, d: -1 | 1) => {
    const imgs = [...v.images];
    [imgs[i], imgs[i + d]] = [imgs[i + d], imgs[i]];
    set("images", imgs);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const specifications = Object.fromEntries(v.specs.filter((s) => s.key.trim()).map((s) => [s.key.trim(), s.value.trim()]));
    const body = {
      name: v.name,
      sku: v.sku,
      brand: v.brand,
      categoryId: v.categoryId,
      description: v.description,
      price: v.price === "" ? undefined : Number(v.price),
      discountPrice: v.discountPrice === "" ? null : Number(v.discountPrice),
      status: v.status,
      isFeatured: v.isFeatured,
      images: v.images.map((i) => ({ url: i.url, ...(i.alt.trim() ? { alt: i.alt.trim() } : {}) })),
      specifications,
      ...(isNew && v.initialStock !== "" ? { initialStock: Number(v.initialStock) } : {}),
      ...(v.lowStockThreshold !== "" ? { lowStockThreshold: Number(v.lowStockThreshold) } : {}),
    };
    const res = await run(() => api<{ id: string }>(isNew ? "/api/v1/admin/products" : `/api/v1/admin/products/${initial.id}`, { method: isNew ? "POST" : "PUT", body }));
    if (res) {
      toast({ tone: "success", title: isNew ? "Product created" : "Product saved" });
      if (isNew) router.push(`/admin/products/${res.id}`);
      router.refresh();
    }
  };

  const imageErr = errors.images ?? Object.entries(errors).find(([k]) => k.startsWith("images."))?.[1];
  const off = v.price && v.discountPrice ? Math.round((1 - Number(v.discountPrice) / Number(v.price)) * 100) : 0;

  return (
    <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-3" data-testid="product-form">
      <div className="space-y-6 lg:col-span-2">
        {formError && <Alert tone="error">{formError}</Alert>}
        <Card>
          <CardHeader title="Details" />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Input className="sm:col-span-2" label="Product name" required value={v.name} onChange={(e) => set("name", e.target.value)} error={errors.name} data-testid="product-name" />
            <Input label="SKU" required value={v.sku} onChange={(e) => set("sku", e.target.value.toUpperCase())} error={errors.sku} hint="4–32 letters, digits or dashes" data-testid="product-sku" />
            <Input label="Brand" required value={v.brand} onChange={(e) => set("brand", e.target.value)} error={errors.brand} data-testid="product-brand" />
            <Select className="sm:col-span-2" label="Category" required value={v.categoryId} onChange={(e) => set("categoryId", e.target.value)} error={errors.categoryId} data-testid="product-category">
              <option value="">Choose a category…</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.isActive ? "" : " (inactive)"}
                </option>
              ))}
            </Select>
            <Textarea className="sm:col-span-2" label="Description" required rows={6} value={v.description} onChange={(e) => set("description", e.target.value)} error={errors.description} hint={`${v.description.length}/5000 characters, at least 20`} data-testid="product-description" />
          </div>
        </Card>

        <Card>
          <CardHeader title="Images" description="The first image is the main product photo. Up to 8." />
          <div className="space-y-3 p-5">
            {imageErr && <Alert tone="error">{imageErr}</Alert>}
            {v.images.length === 0 && <p className="text-sm text-slate-500">No images yet. Add at least one image URL.</p>}
            <ul className="space-y-2" data-testid="product-images">
              {v.images.map((img, i) => (
                <li key={`${img.url}-${i}`} className="flex items-center gap-3 rounded-lg border border-slate-200 p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.url} alt={img.alt || v.name} className="h-14 w-14 shrink-0 rounded-md border border-slate-100 bg-slate-50 object-cover" onError={(e) => ((e.target as HTMLImageElement).style.opacity = "0.3")} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="truncate text-xs text-slate-500" title={img.url}>{i === 0 && <span className="mr-1 rounded bg-brand-100 px-1 text-[10px] font-semibold uppercase text-brand-800">Main</span>}{img.url}</p>
                    <input aria-label={`Alt text for image ${i + 1}`} placeholder="Alt text (optional)" value={img.alt} onChange={(e) => set("images", v.images.map((x, j) => (j === i ? { ...x, alt: e.target.value } : x)))} className="h-8 w-full rounded-md border border-slate-200 px-2 text-sm" />
                  </div>
                  <div className="flex shrink-0 gap-0.5">
                    <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => moveImage(i, -1)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                    <button type="button" aria-label="Move down" disabled={i === v.images.length - 1} onClick={() => moveImage(i, 1)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                    <button type="button" aria-label="Remove image" onClick={() => set("images", v.images.filter((_, j) => j !== i))} className="rounded p-1.5 text-red-600 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <input
                type="url"
                aria-label="Image URL"
                placeholder="https://…/image.jpg"
                value={newImage}
                onChange={(e) => {
                  setNewImage(e.target.value);
                  setImageError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addImage();
                  }
                }}
                className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm"
                data-testid="product-image-url"
              />
              <Button type="button" variant="outline" onClick={addImage} data-testid="product-image-add"><ImagePlus className="h-4 w-4" /> Add</Button>
            </div>
            {imageError && <p role="alert" className="text-xs font-medium text-red-600">{imageError}</p>}
          </div>
        </Card>

        <Card>
          <CardHeader title="Specifications" description="Shown as a table on the product page." />
          <div className="space-y-2 p-5">
            {v.specs.map((s, i) => (
              <div key={i} className="flex gap-2">
                <input aria-label="Specification name" placeholder="e.g. Battery life" value={s.key} onChange={(e) => set("specs", v.specs.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))} className="h-9 w-2/5 rounded-lg border border-slate-300 px-2.5 text-sm" />
                <input aria-label="Specification value" placeholder="e.g. 20 hours" value={s.value} onChange={(e) => set("specs", v.specs.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 text-sm" />
                <button type="button" aria-label="Remove specification" onClick={() => set("specs", v.specs.filter((_, j) => j !== i))} className="rounded p-2 text-slate-500 hover:bg-slate-100"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            {errors.specifications && <p role="alert" className="text-xs font-medium text-red-600">{errors.specifications}</p>}
            <Button type="button" variant="ghost" size="sm" onClick={() => set("specs", [...v.specs, { key: "", value: "" }])}><Plus className="h-4 w-4" /> Add specification</Button>
          </div>
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader title="Status" />
          <div className="space-y-4 p-5">
            <Select label="Visibility" value={v.status} onChange={(e) => set("status", e.target.value as ProductFormValue["status"])} error={errors.status} data-testid="product-status">
              <option value="ACTIVE">Active: visible in the store</option>
              <option value="DRAFT">Draft: hidden, still being prepared</option>
              <option value="INACTIVE">Inactive: hidden from customers</option>
              <option value="ARCHIVED">Archived: retired product</option>
            </Select>
            <Checkbox label="Feature on the homepage" checked={v.isFeatured} onChange={(e) => set("isFeatured", e.target.checked)} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Pricing" description="Whole Naira, VAT is added at checkout." />
          <div className="space-y-4 p-5">
            <Input label="Price (₦)" type="number" inputMode="numeric" min={100} required value={v.price} onChange={(e) => set("price", e.target.value)} error={errors.price} data-testid="product-price" />
            <Input label="Sale price (₦)" type="number" inputMode="numeric" min={1} value={v.discountPrice} onChange={(e) => set("discountPrice", e.target.value)} error={errors.discountPrice} hint={off > 0 ? `${off}% off the regular price` : "Optional. Must be lower than the price."} data-testid="product-discount-price" />
          </div>
        </Card>
        <Card>
          <CardHeader title="Inventory" description={isNew ? undefined : "Use Inventory to add or remove stock."} />
          <div className="space-y-4 p-5">
            {isNew && <Input label="Opening stock" type="number" min={0} value={v.initialStock} onChange={(e) => set("initialStock", e.target.value)} error={errors.initialStock} hint="Recorded as a STOCK_IN movement" data-testid="product-initial-stock" />}
            <Input label="Low-stock alert at" type="number" min={0} value={v.lowStockThreshold} onChange={(e) => set("lowStockThreshold", e.target.value)} error={errors.lowStockThreshold} hint="Alert when available units fall to this level" />
          </div>
        </Card>
        <Button type="submit" className="w-full" size="lg" loading={submitting} data-testid="product-form-submit">
          {isNew ? "Create product" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
