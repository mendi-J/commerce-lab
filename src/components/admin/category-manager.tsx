"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Checkbox, Input, Textarea } from "@/components/ui/field";
import { Alert, Badge, Table, Td, Th } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useApiForm } from "@/components/ui/use-api-form";
import { api, ApiError } from "@/lib/client";

export type AdminCategory = { id: string; name: string; slug: string; description: string | null; imageUrl: string | null; isActive: boolean; sortOrder: number; productCount: number; activeProductCount: number };
type Draft = { id?: string; name: string; description: string; imageUrl: string; isActive: boolean; sortOrder: string };
const blank: Draft = { name: "", description: "", imageUrl: "", isActive: true, sortOrder: "0" };

export function CategoryManager({ categories }: { categories: AdminCategory[] }) {
  const router = useRouter();
  const toast = useToast();
  const { errors, formError, submitting, run, clearField } = useApiForm();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [toDelete, setToDelete] = useState<AdminCategory | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const bodyOf = (d: Draft | AdminCategory) => ({ name: d.name, description: d.description || null, imageUrl: d.imageUrl || null, isActive: d.isActive, sortOrder: Number(d.sortOrder) || 0 });

  const save = async () => {
    if (!draft) return;
    const ok = await run(() => api(draft.id ? `/api/v1/admin/categories/${draft.id}` : "/api/v1/admin/categories", { method: draft.id ? "PUT" : "POST", body: bodyOf(draft) }));
    if (ok) {
      toast({ tone: "success", title: draft.id ? "Category updated" : "Category created" });
      setDraft(null);
      router.refresh();
    }
  };

  const toggle = async (c: AdminCategory) => {
    setBusyId(c.id);
    try {
      await api(`/api/v1/admin/categories/${c.id}`, { method: "PUT", body: { ...bodyOf(c), isActive: !c.isActive } });
      toast({ tone: "success", title: c.isActive ? `${c.name} hidden from the store` : `${c.name} is visible again` });
      router.refresh();
    } catch (e) {
      toast({ tone: "error", title: "Couldn't update category", description: e instanceof ApiError ? e.message : undefined });
    } finally {
      setBusyId(null);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api(`/api/v1/admin/categories/${toDelete.id}`, { method: "DELETE" });
      toast({ tone: "success", title: "Category deleted" });
      setToDelete(null);
      router.refresh();
    } catch (e) {
      toast({ tone: "error", title: "Couldn't delete category", description: e instanceof ApiError ? e.message : undefined });
      setToDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const upd = (k: keyof Draft, v: string | boolean) => {
    setDraft((d) => (d ? { ...d, [k]: v } : d));
    clearField(k);
  };

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setDraft({ ...blank })} data-testid="category-new"><Plus className="h-4 w-4" /> New category</Button>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <Table>
          <thead>
            <tr><Th>Category</Th><Th>Slug</Th><Th className="text-right">Products</Th><Th className="text-right">Order</Th><Th>Status</Th><Th className="text-right">Actions</Th></tr>
          </thead>
          <tbody data-testid="categories-table">
            {categories.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50">
                <Td>
                  <p className="font-medium text-slate-900">{c.name}</p>
                  {c.description && <p className="line-clamp-1 text-xs text-slate-500">{c.description}</p>}
                </Td>
                <Td className="font-mono text-xs">{c.slug}</Td>
                <Td className="text-right tabular-nums">
                  <Link href={`/admin/products?categoryId=${c.id}`} className="hover:underline">{c.productCount}</Link>
                  <span className="block text-xs text-slate-500">{c.activeProductCount} active</span>
                </Td>
                <Td className="text-right tabular-nums">{c.sortOrder}</Td>
                <Td>{c.isActive ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}</Td>
                <Td>
                  <div className="flex justify-end gap-1">
                    <Button variant="ghost" size="sm" onClick={() => setDraft({ id: c.id, name: c.name, description: c.description ?? "", imageUrl: c.imageUrl ?? "", isActive: c.isActive, sortOrder: String(c.sortOrder) })} aria-label={`Edit ${c.name}`} data-testid="category-edit"><Pencil className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="sm" onClick={() => toggle(c)} loading={busyId === c.id} data-testid="category-toggle">{c.isActive ? "Deactivate" : "Activate"}</Button>
                    <Button variant="ghost" size="sm" className="text-red-600" onClick={() => setToDelete(c)} aria-label={`Delete ${c.name}`} data-testid="category-delete"><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>

      <Dialog
        open={!!draft}
        onClose={() => !submitting && setDraft(null)}
        title={draft?.id ? "Edit category" : "New category"}
        footer={
          <>
            <Button variant="outline" onClick={() => setDraft(null)} disabled={submitting}>Cancel</Button>
            <Button onClick={save} loading={submitting} data-testid="category-form-submit">{draft?.id ? "Save" : "Create"}</Button>
          </>
        }
      >
        {draft && (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
            {formError && <Alert tone="error">{formError}</Alert>}
            <Input label="Name" required value={draft.name} onChange={(e) => upd("name", e.target.value)} error={errors.name} data-testid="category-name" />
            <Textarea label="Description" rows={2} value={draft.description} onChange={(e) => upd("description", e.target.value)} error={errors.description} />
            <Input label="Image URL" type="url" value={draft.imageUrl} onChange={(e) => upd("imageUrl", e.target.value)} error={errors.imageUrl} />
            <Input label="Sort order" type="number" min={0} value={draft.sortOrder} onChange={(e) => upd("sortOrder", e.target.value)} error={errors.sortOrder} hint="Lower numbers appear first in menus" />
            <Checkbox label="Visible in the store" checked={draft.isActive} onChange={(e) => upd("isActive", e.target.checked)} />
          </form>
        )}
      </Dialog>

      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        onConfirm={remove}
        loading={deleting}
        tone="danger"
        confirmLabel="Delete"
        title={`Delete ${toDelete?.name}?`}
        description={toDelete && toDelete.productCount > 0 ? `This category still has ${toDelete.productCount} products, so it can't be deleted. Move the products or deactivate the category instead.` : "This can't be undone."}
      />
    </>
  );
}
