"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Minus, Plus, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/client";

export function AddToCartButton({ productId, name, disabled, size = "md", withQuantity = false, max = 10, className }: { productId: string; name: string; disabled?: boolean; size?: "sm" | "md" | "lg"; withQuantity?: boolean; max?: number; className?: string }) {
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const add = async () => {
    if (loading) return;
    setLoading(true);
    try {
      await api("/api/v1/cart/items", { body: { productId, quantity: qty } });
      toast({ tone: "success", title: "Added to cart", description: `${qty} × ${name}` });
      router.refresh();
    } catch (err) {
      toast({ tone: "error", title: "Couldn't add to cart", description: err instanceof ApiError ? err.message : undefined });
    } finally {
      setLoading(false);
    }
  };
  const cap = Math.max(1, Math.min(max, 10));
  return (
    <div className={`flex items-center gap-2 ${className ?? ""}`}>
      {withQuantity && (
        <div className="flex h-12 items-center rounded-lg border border-slate-300 bg-white">
          <button type="button" aria-label="Decrease quantity" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1 || disabled} className="px-3 text-slate-600 disabled:text-slate-300">
            <Minus className="h-4 w-4" />
          </button>
          <span className="w-8 text-center text-sm font-medium" aria-live="polite" data-testid="qty-value">{qty}</span>
          <button type="button" aria-label="Increase quantity" onClick={() => setQty((q) => Math.min(cap, q + 1))} disabled={qty >= cap || disabled} className="px-3 text-slate-600 disabled:text-slate-300">
            <Plus className="h-4 w-4" />
          </button>
        </div>
      )}
      <Button onClick={add} loading={loading} disabled={disabled} size={size} className={withQuantity ? "flex-1" : "w-full"} data-testid="add-to-cart">
        <ShoppingCart className="h-4 w-4" /> {disabled ? "Out of stock" : "Add to cart"}
      </Button>
    </div>
  );
}
