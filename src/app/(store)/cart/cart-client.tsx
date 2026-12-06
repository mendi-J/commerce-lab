"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Bookmark, Loader2, Minus, Plus, ShoppingBag, ShoppingCart, Tag, Trash2, Truck, X } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Alert, Badge, Card, EmptyState, Skeleton } from "@/components/ui/misc";
import { ConfirmDialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { ProductImage } from "@/components/store/product-image";
import { api, ApiError, emitCartChanged, formatNaira } from "@/lib/client";
import { cn } from "@/lib/cn";
import { TotalsBreakdown } from "@/components/checkout/totals";
import type { CartItem, CartView } from "@/components/checkout/types";

export function CartClient({ signedIn, isStaff, firstName, restored }: { signedIn: boolean; isStaff: boolean; firstName: string | null; restored: number }) {
  const router = useRouter();
  const toast = useToast();
  const [cart, setCart] = useState<CartView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, setPending] = useState<Record<string, string>>({});
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string>();
  const [codeBusy, setCodeBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [showRestored, setShowRestored] = useState(restored > 0);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setCart(await api<CartView>("/api/v1/cart"));
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : "We couldn't load your cart.");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial client fetch (the cart can be slowed by the Test Lab)
    load();
  }, [load]);

  const applyView = (v: CartView) => {
    setCart(v);
    emitCartChanged(v.itemCount);
    router.refresh();
  };

  const mutate = async (item: CartItem, action: string, fn: () => Promise<CartView>, success?: string) => {
    if (pending[item.id]) return;
    setPending((p) => ({ ...p, [item.id]: action }));
    try {
      applyView(await fn());
      if (success) toast({ tone: "success", title: success });
    } catch (err) {
      toast({ tone: "error", title: "Couldn't update your cart", description: err instanceof ApiError ? err.message : undefined });
      if (err instanceof ApiError && (err.status === 404 || err.status === 409)) load();
    } finally {
      setPending((p) => {
        const n = { ...p };
        delete n[item.id];
        return n;
      });
    }
  };

  const setQty = (item: CartItem, quantity: number) => mutate(item, "qty", () => api<CartView>(`/api/v1/cart/items/${item.id}`, { method: "PATCH", body: { quantity } }));
  const remove = (item: CartItem) => mutate(item, "remove", () => api<CartView>(`/api/v1/cart/items/${item.id}`, { method: "DELETE" }), `Removed ${item.name}`);
  const saveForLater = (item: CartItem, saved: boolean) =>
    mutate(item, "save", () => api<CartView>(`/api/v1/cart/items/${item.id}`, { method: "PATCH", body: { savedForLater: saved } }), saved ? "Saved for later" : "Moved to cart");

  const applyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (codeBusy) return;
    if (!code.trim()) return setCodeError("Enter a discount code");
    setCodeBusy(true);
    setCodeError(undefined);
    try {
      applyView(await api<CartView>("/api/v1/cart/discount", { body: { code: code.trim() } }));
      setCode("");
      toast({ tone: "success", title: "Discount applied" });
    } catch (err) {
      setCodeError(err instanceof ApiError ? (err.fields.code ?? err.message) : "Couldn't apply this code");
    } finally {
      setCodeBusy(false);
    }
  };

  const removeCode = async () => {
    setCodeBusy(true);
    try {
      applyView(await api<CartView>("/api/v1/cart/discount", { method: "DELETE" }));
    } catch (err) {
      toast({ tone: "error", title: "Couldn't remove the code", description: err instanceof ApiError ? err.message : undefined });
    } finally {
      setCodeBusy(false);
    }
  };

  const clear = async () => {
    setClearing(true);
    try {
      const v = await api<CartView | null>("/api/v1/cart", { method: "DELETE" });
      if (v) applyView(v);
      else await load();
      setConfirmClear(false);
    } catch (err) {
      toast({ tone: "error", title: "Couldn't clear your cart", description: err instanceof ApiError ? err.message : undefined });
    } finally {
      setClearing(false);
    }
  };

  if (loadError) {
    return (
      <Alert tone="error" title="Something went wrong" className="mt-6" action={<Button size="sm" variant="outline" onClick={load}>Retry</Button>}>
        {loadError}
      </Alert>
    );
  }
  if (!cart) return <CartSkeleton />;

  const empty = cart.items.length === 0;
  const goods = cart.totals.subtotal - cart.totals.discount;
  const toFree = Math.max(0, cart.freeDeliveryThreshold - goods);
  const checkoutHref = signedIn ? "/checkout" : "/login?next=%2Fcheckout";

  return (
    <div className="mt-6 space-y-8">
      {showRestored && !empty && (
        <Alert tone="info" title={`Welcome back${firstName ? `, ${firstName}` : ""}. We saved your cart.`} action={<button type="button" aria-label="Dismiss" onClick={() => setShowRestored(false)} className="text-sky-700"><X className="h-4 w-4" /></button>}>
          Items you added on a previous visit are still here, with today&apos;s prices and stock.
        </Alert>
      )}

      {empty ? (
        <Card>
          <EmptyState
            icon={ShoppingCart}
            title="Your cart is empty"
            description={cart.savedItems.length ? "You have items saved for later below. Move them back to your cart when you're ready." : "Browse the catalogue and add something you love."}
            action={<ButtonLink href="/products">Start shopping</ButtonLink>}
          />
        </Card>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
          <div className="min-w-0 space-y-4">
            {cart.issues.length > 0 && (
              <Alert tone="warning" title="Some items need your attention" >
                <ul className="list-disc pl-4">
                  {cart.issues.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              </Alert>
            )}
            <Card>
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
                <p className="text-sm text-slate-600" data-testid="cart-count">
                  {cart.itemCount} item{cart.itemCount === 1 ? "" : "s"}
                </p>
                <Button variant="ghost" size="sm" onClick={() => setConfirmClear(true)} data-testid="cart-clear">
                  <Trash2 className="h-4 w-4" /> Clear cart
                </Button>
              </div>
              <ul className="divide-y divide-slate-100">
                {cart.items.map((item) => (
                  <CartRow key={item.id} item={item} pending={pending[item.id]} onQty={(q) => setQty(item, q)} onRemove={() => remove(item)} onSave={() => saveForLater(item, true)} />
                ))}
              </ul>
            </Card>
          </div>

          <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
            <Card className="p-5">
              <h2 className="text-base font-semibold text-slate-900">Order summary</h2>
              <div className="mt-4">
                {cart.discount?.ok ? (
                  <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm" data-testid="discount-applied">
                    <span className="flex items-center gap-2 text-emerald-800">
                      <Tag className="h-4 w-4" /> <strong>{cart.discount.code}</strong> {cart.discount.description && <span className="hidden text-emerald-700 sm:inline">· {cart.discount.description}</span>}
                    </span>
                    <button type="button" onClick={removeCode} disabled={codeBusy} className="text-emerald-800 hover:underline" data-testid="discount-remove">
                      Remove
                    </button>
                  </div>
                ) : (
                  <form onSubmit={applyCode} className="flex items-start gap-2" noValidate>
                    <Input
                      aria-label="Discount code"
                      placeholder="Discount code"
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value.toUpperCase());
                        setCodeError(undefined);
                      }}
                      error={codeError}
                      className="flex-1"
                      data-testid="discount-input"
                    />
                    <Button type="submit" variant="outline" loading={codeBusy} data-testid="discount-apply">
                      Apply
                    </Button>
                  </form>
                )}
                {cart.discount && !cart.discount.ok && (
                  <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700" role="status">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {cart.discount.code}: {cart.discount.reason}
                    <button type="button" onClick={removeCode} className="ml-auto underline">Remove</button>
                  </p>
                )}
              </div>
              <TotalsBreakdown className="mt-4" totals={cart.totals} discountCode={cart.discount?.ok ? cart.discount.code : null} deliveryLabel="Standard delivery (estimate)" />
              <div className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-600" data-testid="free-delivery">
                <p className="flex items-center gap-2">
                  <Truck className="h-4 w-4 text-brand-600" />
                  {toFree > 0 ? (
                    <span>
                      Add <strong>{formatNaira(toFree)}</strong> more for free standard delivery.
                    </span>
                  ) : (
                    <span className="font-medium text-emerald-700">You qualify for free standard delivery.</span>
                  )}
                </p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuemin={0} aria-valuemax={cart.freeDeliveryThreshold} aria-valuenow={Math.min(goods, cart.freeDeliveryThreshold)} aria-label="Progress to free delivery">
                  <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${Math.min(100, (goods / cart.freeDeliveryThreshold) * 100)}%` }} />
                </div>
              </div>
              <div className="mt-5 hidden lg:block">
                <CheckoutButton href={checkoutHref} canCheckout={cart.canCheckout} signedIn={signedIn} isStaff={isStaff} />
              </div>
              <p className="mt-3 text-center text-xs text-slate-500">Final delivery fee depends on the method you choose at checkout.</p>
            </Card>
          </aside>
        </div>
      )}

      {cart.savedItems.length > 0 && (
        <section aria-labelledby="saved-heading">
          <h2 id="saved-heading" className="mb-3 flex items-center gap-2 text-lg font-semibold text-slate-900">
            <Bookmark className="h-5 w-5" /> Saved for later ({cart.savedItems.length})
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="saved-items">
            {cart.savedItems.map((item) => (
              <li key={item.id}>
                <Card className="flex gap-3 p-3" data-testid="saved-item">
                  <ProductImage src={item.image} alt={item.name} className="h-20 w-20 shrink-0 rounded-md border border-slate-200 bg-white" />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <Link href={`/products/${item.slug}`} className="line-clamp-2 text-sm font-medium text-slate-900 hover:underline">
                      {item.name}
                    </Link>
                    <p className="text-sm text-slate-700">{formatNaira(item.unitPrice)}</p>
                    {item.availability.state !== "OK" && item.availability.state !== "INSUFFICIENT_STOCK" && <p className="text-xs text-red-600">{item.availability.message}</p>}
                    <div className="mt-auto flex gap-3 pt-2 text-sm">
                      <button type="button" className="font-medium text-brand-700 hover:underline disabled:text-slate-400 disabled:no-underline" disabled={!!pending[item.id] || item.availability.state === "OUT_OF_STOCK" || item.availability.state === "UNAVAILABLE"} onClick={() => saveForLater(item, false)} data-testid="move-to-cart">
                        {pending[item.id] === "save" ? "Moving…" : "Move to cart"}
                      </button>
                      <button type="button" className="text-slate-500 hover:text-red-600" disabled={!!pending[item.id]} onClick={() => remove(item)}>
                        Remove
                      </button>
                    </div>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!empty && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.05)] backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-xl items-center gap-4">
            <div>
              <p className="text-xs text-slate-500">Total</p>
              <p className="text-lg font-semibold">{formatNaira(cart.totals.total)}</p>
            </div>
            <CheckoutButton href={checkoutHref} canCheckout={cart.canCheckout} signedIn={signedIn} isStaff={isStaff} className="flex-1" />
          </div>
        </div>
      )}
      {!empty && <div className="h-16 lg:hidden" aria-hidden />}

      <ConfirmDialog open={confirmClear} onClose={() => setConfirmClear(false)} onConfirm={clear} loading={clearing} tone="danger" title="Clear your cart?" description="All items will be removed. Items saved for later are kept." confirmLabel="Clear cart" />
    </div>
  );
}

function CheckoutButton({ href, canCheckout, signedIn, isStaff, className }: { href: string; canCheckout: boolean; signedIn: boolean; isStaff: boolean; className?: string }) {
  if (isStaff) return <p className={cn("text-center text-xs text-slate-500", className)}>Staff accounts can&apos;t place orders. Sign in as a customer to check out.</p>;
  if (!canCheckout) {
    return (
      <Button size="lg" className={cn("w-full", className)} disabled data-testid="checkout-button">
        Resolve cart issues to continue
      </Button>
    );
  }
  return (
    <ButtonLink href={href} size="lg" className={cn("w-full", className)} data-testid="checkout-button">
      <ShoppingBag className="h-4 w-4" /> {signedIn ? "Proceed to checkout" : "Sign in to check out"}
    </ButtonLink>
  );
}

function CartRow({ item, pending, onQty, onRemove, onSave }: { item: CartItem; pending?: string; onQty: (q: number) => void; onRemove: () => void; onSave: () => void }) {
  const a = item.availability;
  const blocked = a.state === "OUT_OF_STOCK" || a.state === "UNAVAILABLE";
  const discounted = item.originalPrice > item.unitPrice;
  return (
    <li className={cn("flex gap-4 px-5 py-4", pending && "opacity-70")} data-testid="cart-item" data-product-id={item.productId} aria-busy={!!pending}>
      <Link href={`/products/${item.slug}`} className="shrink-0">
        <ProductImage src={item.image} alt={item.name} className={cn("h-24 w-24 rounded-lg border border-slate-200 bg-white", blocked && "grayscale")} />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-slate-500">{item.brand}</p>
            <Link href={`/products/${item.slug}`} className="line-clamp-2 font-medium text-slate-900 hover:underline">
              {item.name}
            </Link>
            <p className="mt-0.5 text-sm">
              <span className="font-medium text-slate-900">{formatNaira(item.unitPrice)}</span>
              {discounted && <span className="ml-2 text-xs text-slate-400 line-through">{formatNaira(item.originalPrice)}</span>}
            </p>
          </div>
          <p className="text-base font-semibold text-slate-900" data-testid="cart-line-total">
            {formatNaira(item.lineTotal)}
          </p>
        </div>
        {a.state !== "OK" ? (
          <p className="flex items-center gap-1.5 text-sm font-medium text-red-700" data-testid="cart-item-warning" role="status">
            <AlertTriangle className="h-4 w-4" /> {a.message}
            {a.state === "INSUFFICIENT_STOCK" && a.available > 0 && (
              <button type="button" className="ml-1 font-medium text-brand-700 underline" onClick={() => onQty(Math.min(a.available, a.maxQuantity))}>
                Update to {Math.min(a.available, a.maxQuantity)}
              </button>
            )}
          </p>
        ) : (
          a.message && <Badge tone="amber" className="self-start">{a.message}</Badge>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2">
          {!blocked && (
            <div className="flex h-9 items-center rounded-lg border border-slate-300 bg-white">
              <button type="button" aria-label={`Decrease quantity of ${item.name}`} onClick={() => onQty(item.quantity - 1)} disabled={!!pending || item.quantity <= 1} className="px-2.5 text-slate-600 disabled:text-slate-300" data-testid="cart-qty-dec">
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-8 text-center text-sm font-medium tabular-nums" aria-live="polite" data-testid="cart-qty">
                {pending === "qty" ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : item.quantity}
              </span>
              <button type="button" aria-label={`Increase quantity of ${item.name}`} onClick={() => onQty(item.quantity + 1)} disabled={!!pending || item.quantity >= a.maxQuantity} className="px-2.5 text-slate-600 disabled:text-slate-300" data-testid="cart-qty-inc">
                <Plus className="h-4 w-4" />
              </button>
            </div>
          )}
          <button type="button" onClick={onSave} disabled={!!pending} className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900" data-testid="cart-save-later">
            <Bookmark className="h-4 w-4" /> {pending === "save" ? "Saving…" : "Save for later"}
          </button>
          <button type="button" onClick={onRemove} disabled={!!pending} className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-red-600" data-testid="cart-remove">
            <Trash2 className="h-4 w-4" /> {pending === "remove" ? "Removing…" : "Remove"}
          </button>
          {!blocked && item.quantity >= a.maxQuantity && a.maxQuantity > 0 && <span className="text-xs text-slate-500">Maximum quantity reached</span>}
        </div>
      </div>
    </li>
  );
}

function CartSkeleton() {
  return (
    <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_360px]" aria-busy="true" aria-label="Loading your cart">
      <Card className="divide-y divide-slate-100">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex gap-4 p-5">
            <Skeleton className="h-24 w-24" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-1/4" />
              <Skeleton className="h-8 w-32" />
            </div>
          </div>
        ))}
      </Card>
      <Card className="space-y-3 p-5">
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-10 w-full" />
      </Card>
    </div>
  );
}
