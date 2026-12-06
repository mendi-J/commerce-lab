"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, Check, CreditCard, History, MapPin, Pencil, Plus, ShieldCheck, ShoppingCart, Smartphone, Store, Tag, Truck, Wallet } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import { Alert, Badge, Card, EmptyState, Skeleton } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { ProductImage } from "@/components/store/product-image";
import { api, ApiError, emitCartChanged, formatNaira, newIdempotencyKey } from "@/lib/client";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { TotalsBreakdown } from "@/components/checkout/totals";
import { CHECKOUT_DRAFT_KEY } from "@/components/checkout/clear-draft";
import { DELIVERY_LABELS, METHOD_LABELS, type Address, type CartView, type CheckoutPreview, type DeliveryMethod, type DeliveryOption, type PaymentMethod } from "@/components/checkout/types";
import { AddressForm } from "./address-form";

const STEPS = ["cart", "address", "delivery", "discount", "review", "payment"] as const;
type StepKey = (typeof STEPS)[number];
const STEP_TITLES: Record<StepKey, string> = {
  cart: "Review your cart",
  address: "Delivery address",
  delivery: "Delivery method",
  discount: "Discount code",
  review: "Review your order",
  payment: "Payment method",
};

type Draft = {
  step: StepKey;
  addressId: string | null;
  deliveryMethod: DeliveryMethod | null;
  discountCode: string | null;
  paymentMethod: PaymentMethod | null;
  note: string;
  /** One key per checkout attempt: a repeated "Place order" returns the same order instead of a second one. */
  idempotencyKey: string;
  savedAt: number;
};

const DRAFT_TTL_MS = 24 * 3600_000;
const PAYMENT_OPTIONS: { method: PaymentMethod; Icon: React.ComponentType<{ className?: string }>; hint: string }[] = [
  { method: "CARD", Icon: CreditCard, hint: "Visa, Mastercard, Verve" },
  { method: "BANK_TRANSFER", Icon: Building2, hint: "Pay into a one-time account" },
  { method: "USSD", Icon: Smartphone, hint: "Dial a code from your phone" },
  { method: "WALLET", Icon: Wallet, hint: "Pay instantly from your balance" },
];

function readDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(CHECKOUT_DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Draft;
    if (!d.idempotencyKey || !STEPS.includes(d.step) || Date.now() - d.savedAt > DRAFT_TTL_MS) return null;
    return d;
  } catch {
    return null;
  }
}

type PlaceError = { title: string; message: string; link?: { href: string; label: string }; issues?: string[] };

export function CheckoutFlow({
  addresses: initialAddresses,
  deliveryOptions,
  freeDeliveryThreshold,
  states,
  walletBalance,
  defaultRecipient,
}: {
  addresses: Address[];
  deliveryOptions: DeliveryOption[];
  freeDeliveryThreshold: number;
  states: string[];
  walletBalance: number;
  defaultRecipient: { recipientName: string; phone: string };
}) {
  const router = useRouter();
  const toast = useToast();
  const [addresses, setAddresses] = useState(initialAddresses);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [resumed, setResumed] = useState(false);
  const [cart, setCart] = useState<CartView | null>(null);
  const [cartError, setCartError] = useState<string | null>(null);
  const [preview, setPreview] = useState<CheckoutPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [showAddressForm, setShowAddressForm] = useState(initialAddresses.length === 0);
  const [stepError, setStepError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string>();
  const [codeBusy, setCodeBusy] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<PlaceError | null>(null);
  const [priceChanged, setPriceChanged] = useState(false);
  const placingRef = useRef(false);

  const loadCart = useCallback(async () => {
    setCartError(null);
    try {
      const c = await api<CartView>("/api/v1/cart");
      setCart(c);
      return c;
    } catch (err) {
      setCartError(err instanceof ApiError ? err.message : "We couldn't load your cart.");
      return null;
    }
  }, []);

  // Restore saved progress (abandoned checkout) and load the live cart.
  const hydrated = useRef(false);
  useEffect(() => {
    if (hydrated.current) return;
    hydrated.current = true;
    const saved = readDraft();
    const defaultAddress = initialAddresses.find((a) => a.isDefault) ?? initialAddresses[0];
    const base: Draft = { step: "cart", addressId: defaultAddress?.id ?? null, deliveryMethod: "STANDARD", discountCode: null, paymentMethod: null, note: "", idempotencyKey: newIdempotencyKey(), savedAt: Date.now() };
    if (saved && saved.step !== "cart") {
      const addressOk = !saved.addressId || initialAddresses.some((a) => a.id === saved.addressId);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate from localStorage after mount
      setDraft({ ...base, ...saved, addressId: addressOk ? saved.addressId : base.addressId, step: addressOk ? saved.step : "address" });
      setResumed(true);
    } else {
      setDraft(saved ? { ...base, ...saved } : base);
    }
    loadCart().then((c) => {
      if (c?.discountCode) setDraft((d) => (d && !d.discountCode ? { ...d, discountCode: c.discountCode } : d));
    });
  }, [initialAddresses, loadCart]);

  useEffect(() => {
    if (!draft) return;
    try {
      localStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify({ ...draft, savedAt: Date.now() }));
    } catch {
      // Private mode: progress just isn't saved.
    }
  }, [draft]);

  const update = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  const quoteReady = !!draft?.deliveryMethod && (draft.deliveryMethod === "PICKUP" || !!draft.addressId);
  const quoteKey = draft ? `${draft.addressId}|${draft.deliveryMethod}|${draft.discountCode}|${cart?.itemCount}|${cart?.totals.subtotal}` : "";

  const fetchPreview = useCallback(
    async (d: Draft, signal?: AbortSignal) => {
      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const p = await api<CheckoutPreview>("/api/v1/checkout/preview", {
          body: { addressId: d.deliveryMethod === "PICKUP" ? null : d.addressId, deliveryMethod: d.deliveryMethod, discountCode: d.discountCode },
          signal,
        });
        setPreview(p);
        return p;
      } catch (err) {
        if ((err as Error).name === "AbortError") return null;
        setPreview(null);
        setPreviewError(err instanceof ApiError ? err.message : "We couldn't price your order.");
        return null;
      } finally {
        if (!signal?.aborted) setPreviewLoading(false);
      }
    },
    [],
  );

  // Keep the live quote in step with address, delivery method, discount and cart changes.
  useEffect(() => {
    if (!draft || !quoteReady || !cart || cart.items.length === 0) return;
    const ctrl = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- re-quote from the server when pricing inputs change
    fetchPreview(draft, ctrl.signal);
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- quoteKey captures the inputs that change the price
  }, [quoteKey, quoteReady, fetchPreview]);

  const stepIndex = draft ? STEPS.indexOf(draft.step) : 0;
  const goto = (s: StepKey) => {
    setStepError(null);
    update({ step: s });
    requestAnimationFrame(() => document.getElementById(`step-${s}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const next = () => {
    if (!draft || !cart) return;
    setStepError(null);
    const s = draft.step;
    if (s === "cart" && !cart.canCheckout) return setStepError("Fix the items in your cart before continuing.");
    if (s === "address" && draft.deliveryMethod !== "PICKUP" && !draft.addressId) return setStepError("Choose a delivery address or add a new one.");
    if (s === "delivery") {
      if (!draft.deliveryMethod) return setStepError("Choose a delivery method.");
      if (draft.deliveryMethod !== "PICKUP" && !draft.addressId) {
        setStepError("Choose a delivery address for home delivery.");
        return goto("address");
      }
    }
    if (s === "review" && (!preview || previewLoading)) return setStepError("Your order total is still being calculated.");
    if (s === "review" && preview?.discountError) return setStepError("Remove or replace the discount code that can't be applied.");
    goto(STEPS[STEPS.indexOf(s) + 1]);
  };

  const applyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (codeBusy) return;
    if (!code.trim()) return setCodeError("Enter a discount code");
    setCodeBusy(true);
    setCodeError(undefined);
    try {
      const v = await api<CartView>("/api/v1/cart/discount", { body: { code: code.trim() } });
      setCart(v);
      update({ discountCode: v.discountCode });
      setCode("");
      toast({ tone: "success", title: "Discount applied", description: v.discount?.description });
    } catch (err) {
      setCodeError(err instanceof ApiError ? (err.fields.code ?? err.message) : "Couldn't apply this code");
    } finally {
      setCodeBusy(false);
    }
  };
  const removeCode = async () => {
    setCodeBusy(true);
    try {
      const v = await api<CartView | null>("/api/v1/cart/discount", { method: "DELETE" });
      if (v) setCart(v);
      update({ discountCode: null });
    } catch (err) {
      toast({ tone: "error", title: "Couldn't remove the code", description: err instanceof ApiError ? err.message : undefined });
    } finally {
      setCodeBusy(false);
    }
  };

  const placeOrder = async () => {
    if (!draft || !preview || placingRef.current) return;
    if (!draft.paymentMethod) return setStepError("Choose how you'd like to pay.");
    placingRef.current = true;
    setPlacing(true);
    setPlaceError(null);
    setStepError(null);
    try {
      const res = await api<{ order: { id: string; reference: string }; duplicate: boolean }>("/api/v1/checkout", {
        body: {
          addressId: draft.deliveryMethod === "PICKUP" ? null : draft.addressId,
          deliveryMethod: draft.deliveryMethod,
          discountCode: draft.discountCode,
          paymentMethod: draft.paymentMethod,
          note: draft.note || null,
          idempotencyKey: draft.idempotencyKey,
          expectedTotal: preview.totals.total,
        },
      });
      try {
        localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      } catch {}
      emitCartChanged(0);
      router.push(`/checkout/pay/${res.order.id}?method=${draft.paymentMethod}`);
      router.refresh();
      return; // keep the button disabled while navigating
    } catch (err) {
      placingRef.current = false;
      setPlacing(false);
      if (!(err instanceof ApiError)) return setPlaceError({ title: "Something went wrong", message: "Please try again. You won't be charged twice." });
      switch (err.code) {
        case "PRICE_CHANGED": {
          setPriceChanged(true);
          await fetchPreview(draft);
          await loadCart();
          goto("review");
          return setPlaceError({ title: "Your total changed", message: err.message });
        }
        case "CART_EMPTY":
          return setPlaceError({ title: "Your cart is empty", message: "There's nothing to order. If you already placed this order, you'll find it in your orders.", link: { href: "/account/orders", label: "View my orders" } });
        case "CART_ITEMS_UNAVAILABLE":
          await loadCart();
          return setPlaceError({ title: "Some items are no longer available", message: err.message, issues: (err.details.issues as string[]) ?? [], link: { href: "/cart", label: "Update cart" } });
        case "INSUFFICIENT_STOCK":
        case "OUT_OF_STOCK":
          await loadCart();
          return setPlaceError({ title: "Not enough stock", message: err.message, link: { href: "/cart", label: "Update cart" } });
        case "INSUFFICIENT_WALLET_BALANCE":
          goto("payment");
          return setPlaceError({ title: "Wallet balance too low", message: err.message, link: { href: "/account/wallet", label: "Fund wallet" } });
        case "VALIDATION_ERROR":
          if (err.fields.addressId) goto("address");
          else if (err.fields.deliveryMethod) goto("delivery");
          else if (err.fields.discountCode) goto("discount");
          return setPlaceError({ title: "Check your details", message: Object.values(err.fields)[0] ?? err.message });
        default:
          if (err.code.startsWith("DISCOUNT")) {
            goto("discount");
            setCodeError(err.fields.discountCode ?? err.message);
            return setPlaceError({ title: "Discount code can't be used", message: err.message });
          }
          if (err.status === 401) return setPlaceError({ title: "Your session has expired", message: "Sign in again to finish checking out. Your progress is saved.", link: { href: "/login?next=%2Fcheckout", label: "Sign in" } });
          if (err.status === 429) return setPlaceError({ title: "Too many attempts", message: err.message });
          return setPlaceError({ title: "We couldn't place your order", message: `${err.message}${err.requestId ? ` (ref ${err.requestId})` : ""}` });
      }
    }
  };

  const totals = preview?.totals ?? cart?.totals ?? null;
  const goods = cart ? cart.totals.subtotal - cart.totals.discount : 0;
  const selectedAddress = useMemo(() => addresses.find((a) => a.id === draft?.addressId) ?? null, [addresses, draft?.addressId]);
  const option = deliveryOptions.find((o) => o.method === draft?.deliveryMethod) ?? null;

  if (cartError) {
    return (
      <Alert tone="error" title="Something went wrong" className="mt-6" action={<Button size="sm" variant="outline" onClick={loadCart}>Retry</Button>}>
        {cartError}
      </Alert>
    );
  }
  if (!draft || !cart) return <FlowSkeleton />;
  if (cart.items.length === 0) {
    return (
      <Card className="mt-6">
        <EmptyState icon={ShoppingCart} title="Your cart is empty" description="Add items to your cart to check out. If you just placed an order, you can find it in your account." action={<div className="flex gap-2"><ButtonLink href="/products">Browse products</ButtonLink><ButtonLink href="/account/orders" variant="outline">My orders</ButtonLink></div>} />
      </Card>
    );
  }

  const state = (s: StepKey) => (STEPS.indexOf(s) < stepIndex ? "done" : s === draft.step ? "current" : "upcoming");
  const walletInfo = preview?.wallet ?? { balance: walletBalance, sufficient: walletBalance >= (totals?.total ?? 0) };

  return (
    <div className="mt-6 grid gap-8 pb-24 lg:grid-cols-[1fr_380px] lg:pb-0">
      <div className="min-w-0 space-y-3">
        {resumed && (
          <Alert tone="info" title="Welcome back — we saved your checkout" action={<button type="button" className="text-sm font-medium underline" onClick={() => { setResumed(false); goto("cart"); }}>Start over</button>}>
            <span className="inline-flex items-center gap-1.5"><History className="h-4 w-4" /> Pick up where you left off. Prices and stock have been re-checked.</span>
          </Alert>
        )}

        {/* 1. Cart */}
        <Step id="cart" n={1} state={state("cart")} onEdit={() => goto("cart")} summary={`${cart.itemCount} item${cart.itemCount === 1 ? "" : "s"} · ${formatNaira(cart.totals.subtotal)}`}>
          {!cart.canCheckout && (
            <Alert tone="warning" title="Some items need attention" action={<Link href="/cart" className="text-sm font-medium underline">Edit cart</Link>}>
              <ul className="list-disc pl-4">{cart.issues.map((i) => <li key={i}>{i}</li>)}</ul>
            </Alert>
          )}
          <ul className="divide-y divide-slate-100">
            {cart.items.map((i) => (
              <li key={i.id} className="flex items-center gap-3 py-3" data-testid="checkout-item">
                <ProductImage src={i.image} alt={i.name} className="h-14 w-14 shrink-0 rounded-md border border-slate-200 bg-white" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{i.name}</p>
                  <p className="text-xs text-slate-500">
                    {i.quantity} × {formatNaira(i.unitPrice)}
                  </p>
                  {i.availability.state !== "OK" && <p className="text-xs font-medium text-red-600">{i.availability.message}</p>}
                </div>
                <span className="text-sm font-medium">{formatNaira(i.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <StepActions onNext={next} disabled={!cart.canCheckout} extra={<Link href="/cart" className="text-sm text-brand-700 hover:underline">Edit cart</Link>} />
        </Step>

        {/* 2. Address */}
        <Step
          id="address"
          n={2}
          state={state("address")}
          onEdit={() => goto("address")}
          summary={draft.deliveryMethod === "PICKUP" ? "Store pickup — no delivery address needed" : selectedAddress ? `${selectedAddress.recipientName}, ${selectedAddress.street}, ${selectedAddress.city}` : "No address selected"}
        >
          {draft.deliveryMethod === "PICKUP" && (
            <Alert tone="info" className="mb-3">You chose store pickup, so a delivery address isn&apos;t needed. Pick an address only if you switch to home delivery.</Alert>
          )}
          {addresses.length > 0 && (
            <fieldset className="grid gap-2 sm:grid-cols-2">
              <legend className="sr-only">Saved addresses</legend>
              {addresses.map((a) => (
                <label key={a.id} className={cn("flex cursor-pointer gap-3 rounded-xl border p-3 text-sm", draft.addressId === a.id ? "border-brand-500 bg-brand-50/60 ring-1 ring-brand-500" : "border-slate-200 hover:border-slate-300")} data-testid="address-option">
                  <input type="radio" name="address" className="mt-1 accent-brand-600" checked={draft.addressId === a.id} onChange={() => update({ addressId: a.id })} />
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 font-medium text-slate-900">
                      {a.recipientName} {a.isDefault && <Badge tone="brand">Default</Badge>} <Badge>{a.addressType.toLowerCase()}</Badge>
                    </span>
                    <span className="block text-slate-600">{a.street}</span>
                    <span className="block text-slate-600">
                      {a.city}, {a.state}
                    </span>
                    <span className="block text-slate-500">{a.phone}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {showAddressForm ? (
            <div className="mt-3">
              <AddressForm
                states={states}
                defaults={addresses.length === 0 ? defaultRecipient : undefined}
                onSaved={(a) => {
                  setAddresses((all) => [...(a.isDefault ? all.map((x) => ({ ...x, isDefault: false })) : all), a]);
                  update({ addressId: a.id });
                  setShowAddressForm(false);
                  toast({ tone: "success", title: "Address saved" });
                }}
                onCancel={addresses.length ? () => setShowAddressForm(false) : undefined}
              />
            </div>
          ) : (
            <Button variant="outline" size="sm" className="mt-3" onClick={() => setShowAddressForm(true)} data-testid="add-address">
              <Plus className="h-4 w-4" /> Add a new address
            </Button>
          )}
          <StepActions
            onNext={next}
            extra={
              deliveryOptions.some((o) => o.method === "PICKUP") && draft.deliveryMethod !== "PICKUP" ? (
                <button type="button" className="text-sm text-brand-700 hover:underline" onClick={() => { update({ deliveryMethod: "PICKUP" }); goto("delivery"); }} data-testid="choose-pickup">
                  Pick up in store instead
                </button>
              ) : null
            }
          />
        </Step>

        {/* 3. Delivery */}
        <Step id="delivery" n={3} state={state("delivery")} onEdit={() => goto("delivery")} summary={option ? `${DELIVERY_LABELS[option.method]} · ${feeLabel(option, goods, freeDeliveryThreshold)} · ${option.minDays}-${option.maxDays} days` : "Not chosen"}>
          <fieldset className="space-y-2">
            <legend className="sr-only">Delivery method</legend>
            {deliveryOptions.map((o) => {
              const Icon = o.method === "PICKUP" ? Store : Truck;
              const selected = draft.deliveryMethod === o.method;
              return (
                <label key={o.method} className={cn("flex cursor-pointer items-start gap-3 rounded-xl border p-4", selected ? "border-brand-500 bg-brand-50/60 ring-1 ring-brand-500" : "border-slate-200 hover:border-slate-300")} data-testid={`delivery-option-${o.method}`}>
                  <input type="radio" name="delivery" className="mt-1 accent-brand-600" checked={selected} onChange={() => update({ deliveryMethod: o.method })} />
                  <Icon className="mt-0.5 h-5 w-5 text-slate-500" />
                  <span className="flex-1 text-sm">
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-slate-900">{o.label ?? DELIVERY_LABELS[o.method]}</span>
                      <span className="font-semibold text-slate-900">{feeLabel(o, goods, freeDeliveryThreshold)}</span>
                    </span>
                    <span className="block text-slate-600">
                      {o.method === "PICKUP" ? `Ready in ${o.minDays}-${o.maxDays} days` : `Arrives in ${o.minDays}-${o.maxDays} business days`}
                    </span>
                    {o.method === "PICKUP" && o.pickupLocation && (
                      <span className="mt-1 flex items-start gap-1 text-slate-500">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {o.pickupLocation}
                      </span>
                    )}
                    {o.method === "STANDARD" && goods < freeDeliveryThreshold && <span className="block text-xs text-slate-500">Free on orders over {formatNaira(freeDeliveryThreshold)}</span>}
                  </span>
                </label>
              );
            })}
          </fieldset>
          <StepActions onNext={next} />
        </Step>

        {/* 4. Discount */}
        <Step id="discount" n={4} state={state("discount")} onEdit={() => goto("discount")} summary={draft.discountCode ? `${draft.discountCode}${preview?.discount ? ` · −${formatNaira(preview.discount.amount)}` : ""}` : "No code applied"}>
          {draft.discountCode ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm" data-testid="discount-applied">
              <span className="flex items-center gap-2 text-emerald-800">
                <Tag className="h-4 w-4" /> <strong>{draft.discountCode}</strong>
                {preview?.discount && <span>saves you {formatNaira(preview.discount.amount)}</span>}
              </span>
              <button type="button" onClick={removeCode} disabled={codeBusy} className="font-medium text-emerald-800 hover:underline" data-testid="discount-remove">
                Remove
              </button>
            </div>
          ) : (
            <form onSubmit={applyCode} noValidate className="flex max-w-md items-start gap-2">
              <Input aria-label="Discount code" placeholder="Enter code, e.g. WELCOME10" value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setCodeError(undefined); }} error={codeError} className="flex-1" data-testid="discount-input" />
              <Button type="submit" variant="outline" loading={codeBusy} data-testid="discount-apply">
                Apply
              </Button>
            </form>
          )}
          {preview?.discountError && (
            <Alert tone="warning" className="mt-3" title="This code can't be applied">
              {preview.discountError}
            </Alert>
          )}
          <StepActions onNext={next} label={draft.discountCode ? "Continue" : "Continue without a code"} />
        </Step>

        {/* 5. Review */}
        <Step id="review" n={5} state={state("review")} onEdit={() => goto("review")} summary={preview ? `Total ${formatNaira(preview.totals.total)}` : "—"}>
          {priceChanged && placeError?.title === "Your total changed" && (
            <Alert tone="warning" title="Prices or availability changed" className="mb-3">
              Please review the updated total below before placing your order.
            </Alert>
          )}
          {previewError ? (
            <Alert tone="error" title="We couldn't price your order" action={<Button size="sm" variant="outline" onClick={() => fetchPreview(draft)}>Retry</Button>}>
              {previewError}
            </Alert>
          ) : !preview || previewLoading ? (
            <div className="space-y-2" aria-busy="true">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : (
            <div className="space-y-4" data-testid="order-review">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg bg-slate-50 p-3 text-sm">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{preview.deliveryMethod === "PICKUP" ? "Pickup" : "Deliver to"}</p>
                  {preview.address?.type === "PICKUP" ? (
                    <p className="mt-1 text-slate-700">{preview.address.location}</p>
                  ) : (
                    <p className="mt-1 text-slate-700">
                      {preview.address?.recipientName}
                      <br />
                      {preview.address?.street}, {preview.address?.city}, {preview.address?.state}
                      <br />
                      {preview.address?.phone}
                    </p>
                  )}
                </div>
                <div className="rounded-lg bg-slate-50 p-3 text-sm">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{DELIVERY_LABELS[preview.deliveryMethod]}</p>
                  <p className="mt-1 text-slate-700">
                    {preview.deliveryMethod === "PICKUP" ? "Ready by" : "Estimated delivery by"} <strong>{formatDate(preview.estimatedDelivery, { weekday: "short", day: "numeric", month: "short" })}</strong>
                  </p>
                  <p className="text-slate-500">{preview.totals.deliveryFee === 0 ? "Free" : formatNaira(preview.totals.deliveryFee)}</p>
                </div>
              </div>
              <ul className="divide-y divide-slate-100 text-sm">
                {preview.items.map((i) => (
                  <li key={i.id} className="flex justify-between gap-3 py-2">
                    <span className="text-slate-700">
                      {i.name} <span className="text-slate-400">× {i.quantity}</span>
                    </span>
                    <span className="font-medium">{formatNaira(i.lineTotal)}</span>
                  </li>
                ))}
              </ul>
              <TotalsBreakdown totals={preview.totals} discountCode={preview.discount?.code} deliveryLabel={DELIVERY_LABELS[preview.deliveryMethod]} />
              <Textarea label="Delivery note (optional)" rows={2} maxLength={300} placeholder="E.g. call on arrival, gate code…" value={draft.note} onChange={(e) => update({ note: e.target.value })} />
            </div>
          )}
          <StepActions onNext={next} disabled={!preview || previewLoading} label="Continue to payment" />
        </Step>

        {/* 6. Payment method + place order */}
        <Step id="payment" n={6} state={state("payment")} onEdit={() => goto("payment")} summary={draft.paymentMethod ? METHOD_LABELS[draft.paymentMethod] : "Not chosen"}>
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="sr-only">Payment method</legend>
            {PAYMENT_OPTIONS.map(({ method, Icon, hint }) => {
              const selected = draft.paymentMethod === method;
              const short = method === "WALLET" && !walletInfo.sufficient;
              return (
                <label key={method} className={cn("flex cursor-pointer items-start gap-3 rounded-xl border p-3", selected ? "border-brand-500 bg-brand-50/60 ring-1 ring-brand-500" : "border-slate-200 hover:border-slate-300", short && "opacity-70")} data-testid={`payment-method-${method}`}>
                  <input type="radio" name="pay" className="mt-1 accent-brand-600" checked={selected} onChange={() => update({ paymentMethod: method })} />
                  <Icon className="mt-0.5 h-5 w-5 text-slate-500" />
                  <span className="text-sm">
                    <span className="block font-medium text-slate-900">{METHOD_LABELS[method]}</span>
                    <span className={cn("block text-xs", short ? "text-amber-700" : "text-slate-500")}>
                      {method === "WALLET" ? `Balance ${formatNaira(walletInfo.balance)}${short ? " — insufficient" : ""}` : hint}
                    </span>
                  </span>
                </label>
              );
            })}
          </fieldset>
          {draft.paymentMethod === "WALLET" && !walletInfo.sufficient && (
            <Alert tone="warning" className="mt-3" title="Insufficient wallet balance" action={<Link href="/account/wallet" className="text-sm font-medium underline">Fund wallet</Link>}>
              Your balance is {formatNaira(walletInfo.balance)}. Top up or choose another method.
            </Alert>
          )}
          <p className="mt-3 flex items-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="h-4 w-4 text-brand-600" /> You&apos;ll complete payment on the next screen. Stock is held for 30 minutes after you place the order.
          </p>
          <div className="mt-4 hidden lg:block">
            <Button size="lg" className="w-full" onClick={placeOrder} loading={placing} disabled={!preview || previewLoading || !draft.paymentMethod || (draft.paymentMethod === "WALLET" && !walletInfo.sufficient)} data-testid="place-order">
              Place order{preview ? ` · ${formatNaira(preview.totals.total)}` : ""}
            </Button>
          </div>
        </Step>

        {stepError && (
          <Alert tone="error" title="Before you continue">
            {stepError}
          </Alert>
        )}
        {placeError && (
          <Alert tone="error" title={placeError.title} action={placeError.link ? <Link href={placeError.link.href} className="text-sm font-medium underline">{placeError.link.label}</Link> : undefined}>
            <p data-testid="place-error">{placeError.message}</p>
            {placeError.issues && placeError.issues.length > 0 && <ul className="mt-1 list-disc pl-4">{placeError.issues.map((i) => <li key={i}>{i}</li>)}</ul>}
          </Alert>
        )}
      </div>

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <Card className="p-5" data-testid="checkout-summary">
          <h2 className="text-base font-semibold text-slate-900">Order summary</h2>
          <p className="mt-1 text-sm text-slate-500">
            {cart.itemCount} item{cart.itemCount === 1 ? "" : "s"}
          </p>
          {totals && (
            <TotalsBreakdown
              className={cn("mt-4", previewLoading && "opacity-60")}
              totals={totals}
              discountCode={preview?.discount?.code ?? (cart.discount?.ok ? cart.discount.code : null)}
              deliveryLabel={preview ? DELIVERY_LABELS[preview.deliveryMethod] : "Delivery (estimate)"}
            />
          )}
          <p className="mt-4 text-xs text-slate-500">Prices include all applicable discounts. VAT is charged on goods only.</p>
        </Card>
      </aside>

      {draft.step === "payment" && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
          <Button size="lg" className="w-full" onClick={placeOrder} loading={placing} disabled={!preview || previewLoading || !draft.paymentMethod || (draft.paymentMethod === "WALLET" && !walletInfo.sufficient)} data-testid="place-order-mobile">
            Place order{preview ? ` · ${formatNaira(preview.totals.total)}` : ""}
          </Button>
        </div>
      )}
    </div>
  );
}

function feeLabel(o: DeliveryOption, goods: number, threshold: number) {
  if (o.method === "STANDARD" && goods >= threshold) return "Free";
  return o.fee === 0 ? "Free" : formatNaira(o.fee);
}

function Step({ id, n, state, summary, onEdit, children }: { id: StepKey; n: number; state: "done" | "current" | "upcoming"; summary: string; onEdit: () => void; children: React.ReactNode }) {
  return (
    <section id={`step-${id}`} aria-labelledby={`step-${id}-title`} className={cn("scroll-mt-24 rounded-xl border bg-white shadow-sm", state === "current" ? "border-slate-300" : "border-slate-200")} data-testid={`checkout-step-${id}`} data-state={state}>
      <div className="flex items-center gap-3 px-5 py-4">
        <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold", state === "done" ? "bg-brand-600 text-white" : state === "current" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500")} aria-hidden>
          {state === "done" ? <Check className="h-4 w-4" /> : n}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={`step-${id}-title`} className={cn("text-base font-semibold", state === "upcoming" ? "text-slate-400" : "text-slate-900")}>
            {STEP_TITLES[id]}
          </h2>
          {state === "done" && <p className="truncate text-sm text-slate-500">{summary}</p>}
        </div>
        {state === "done" && (
          <Button variant="ghost" size="sm" onClick={onEdit} aria-label={`Change ${STEP_TITLES[id].toLowerCase()}`}>
            <Pencil className="h-4 w-4" /> Change
          </Button>
        )}
      </div>
      {state === "current" && <div className="border-t border-slate-100 px-5 py-4">{children}</div>}
    </section>
  );
}

function StepActions({ onNext, disabled, label = "Continue", extra }: { onNext: () => void; disabled?: boolean; label?: string; extra?: React.ReactNode }) {
  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <div>{extra}</div>
      <Button onClick={onNext} disabled={disabled} data-testid="checkout-next">
        {label}
      </Button>
    </div>
  );
}

function FlowSkeleton() {
  return (
    <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_380px]" aria-busy="true" aria-label="Loading checkout">
      <div className="space-y-3">
        {[0, 1, 2, 3].map((i) => (
          <Card key={i} className="flex items-center gap-3 p-5">
            <Skeleton className="h-7 w-7 rounded-full" />
            <Skeleton className="h-5 w-48" />
          </Card>
        ))}
      </div>
      <Card className="space-y-3 p-5">
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-6 w-2/3" />
      </Card>
    </div>
  );
}
