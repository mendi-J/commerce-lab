"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Eye, EyeOff, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/client";

/** Activate/deactivate and delete (or archive, when the product has orders) for one product. */
export function ProductActions({ id, name, status, compact = false, redirectOnDelete }: { id: string; name: string; status: string; compact?: boolean; redirectOnDelete?: string }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<"status" | "delete" | null>(null);
  const [confirm, setConfirm] = useState(false);
  const active = status === "ACTIVE";

  const toggle = async () => {
    setBusy("status");
    try {
      await api(`/api/v1/admin/products/${id}/status`, { body: { status: active ? "INACTIVE" : "ACTIVE" } });
      toast({ tone: "success", title: active ? "Product hidden from the store" : "Product is now live" });
      router.refresh();
    } catch (e) {
      toast({ tone: "error", title: "Couldn't update product", description: e instanceof ApiError ? e.message : undefined });
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy("delete");
    try {
      const res = await api<{ archived: boolean; deleted: boolean }>(`/api/v1/admin/products/${id}`, { method: "DELETE" });
      toast({ tone: "success", title: res.archived ? "Product archived" : "Product deleted", description: res.archived ? "It has order history, so it was archived instead of deleted." : undefined });
      setConfirm(false);
      if (redirectOnDelete) router.push(redirectOnDelete);
      router.refresh();
    } catch (e) {
      toast({ tone: "error", title: "Couldn't delete product", description: e instanceof ApiError ? e.message : undefined });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex items-center justify-end gap-1">
      {status !== "ARCHIVED" && (
        <Button variant={compact ? "ghost" : "outline"} size="sm" onClick={toggle} loading={busy === "status"} data-testid="product-toggle-status" aria-label={active ? `Deactivate ${name}` : `Activate ${name}`}>
          {active ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          {compact ? null : active ? "Deactivate" : "Activate"}
        </Button>
      )}
      {status !== "ARCHIVED" && (
        <Button variant={compact ? "ghost" : "outline"} size="sm" onClick={() => setConfirm(true)} className="text-red-600" data-testid="product-delete" aria-label={`Delete ${name}`}>
          <Trash2 className="h-4 w-4" />
          {compact ? null : "Delete"}
        </Button>
      )}
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={remove}
        loading={busy === "delete"}
        tone="danger"
        confirmLabel="Delete"
        title={`Delete ${name}?`}
        description="Products that appear in past orders are archived instead, so order history stays intact."
      />
    </div>
  );
}
