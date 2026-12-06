"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CreditCard, Download, LifeBuoy, RotateCcw, XCircle } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select, Textarea } from "@/components/ui/field";
import { Alert } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useApiForm } from "@/components/ui/use-api-form";
import { api, ApiError, formatNaira } from "@/lib/client";

export const REFUND_REASONS: { value: string; label: string; deliveredOnly?: boolean }[] = [
  { value: "PRODUCT_DAMAGED", label: "Product damaged", deliveredOnly: true },
  { value: "WRONG_PRODUCT", label: "Wrong product delivered", deliveredOnly: true },
  { value: "QUALITY_ISSUE", label: "Product quality issue", deliveredOnly: true },
  { value: "NOT_RECEIVED", label: "Product not received" },
  { value: "DUPLICATE_PAYMENT", label: "Duplicate payment" },
  { value: "CUSTOMER_CANCELLATION", label: "Customer cancellation" },
  { value: "OTHER", label: "Other" },
];

export type ActionOrder = {
  id: string;
  reference: string;
  status: string;
  paymentStatus: string;
  total: number;
  cancellationRequestedAt: string | null;
  items: { id: string; productName: string; quantity: number; refundedQuantity: number; unitPrice: number }[];
};

export type OrderCapabilities = { pay: boolean; cancel: boolean; requestCancellation: boolean; refund: boolean; receipt: boolean };

/** Customer actions on an order: pay, cancel or request cancellation, request a refund, receipt and help. */
export function OrderActions({ order, can }: { order: ActionOrder; can: OrderCapabilities }) {
  const [dialog, setDialog] = useState<"cancel" | "request" | "refund" | null>(null);
  return (
    <div className="flex flex-wrap gap-2" data-testid="order-actions">
      {can.pay && (
        <ButtonLink href={`/checkout/pay/${order.id}`} data-testid="pay-now">
          <CreditCard className="h-4 w-4" /> {order.paymentStatus === "FAILED" ? "Retry payment" : "Pay now"}
        </ButtonLink>
      )}
      {can.cancel && (
        <Button variant="outline" onClick={() => setDialog("cancel")} data-testid="cancel-order">
          <XCircle className="h-4 w-4" /> Cancel order
        </Button>
      )}
      {can.requestCancellation && (
        <Button variant="outline" onClick={() => setDialog("request")} data-testid="request-cancellation">
          <XCircle className="h-4 w-4" /> Request cancellation
        </Button>
      )}
      {can.refund && (
        <Button variant="outline" onClick={() => setDialog("refund")} data-testid="request-refund">
          <RotateCcw className="h-4 w-4" /> Request refund
        </Button>
      )}
      {can.receipt && (
        <a href={`/api/v1/orders/${order.id}/receipt`} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50" data-testid="download-receipt">
          <Download className="h-4 w-4" /> Receipt
        </a>
      )}
      <ButtonLink href={`/account/support/new?orderId=${order.id}`} variant="ghost" data-testid="order-help">
        <LifeBuoy className="h-4 w-4" /> Get help
      </ButtonLink>

      <CancelDialog order={order} mode={dialog === "cancel" ? "cancel" : dialog === "request" ? "request" : null} onClose={() => setDialog(null)} onNeedsRequest={() => setDialog("request")} />
      <RefundDialog order={order} open={dialog === "refund"} onClose={() => setDialog(null)} />
    </div>
  );
}

function CancelDialog({ order, mode, onClose, onNeedsRequest }: { order: ActionOrder; mode: "cancel" | "request" | null; onClose: () => void; onNeedsRequest: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [preset, setPreset] = useState("");
  const [details, setDetails] = useState("");
  const { errors, setErrors, formError, submitting, run } = useApiForm();
  const paid = order.paymentStatus === "PAID";
  const reason = preset === "__other" ? details.trim() : details.trim() ? `${preset}: ${details.trim()}` : preset;

  const submit = async () => {
    if (!preset) return setErrors({ reason: "Choose a reason" });
    if (mode === "cancel") {
      let needsRequest = false;
      const res = await run(async () => {
        try {
          return await api<{ refundId: string | null }>(`/api/v1/orders/${order.id}/cancel`, { body: { reason } });
        } catch (err) {
          if (err instanceof ApiError && err.code === "CANCELLATION_REQUIRES_APPROVAL") {
            needsRequest = true;
            return undefined;
          }
          throw err;
        }
      });
      if (needsRequest) {
        toast({ tone: "info", title: "This order is already being prepared", description: "Send a cancellation request and our team will review it." });
        onNeedsRequest();
        return;
      }
      if (res) {
        toast({ tone: "success", title: "Order cancelled", description: res.refundId ? `${formatNaira(order.total)} is being refunded to your original payment method.` : undefined });
        onClose();
        router.refresh();
      }
    } else {
      const res = await run(() => api(`/api/v1/orders/${order.id}/cancellation-request`, { body: { reason } }));
      if (res) {
        toast({ tone: "success", title: "Cancellation requested", description: "We'll let you know once our team has reviewed it." });
        onClose();
        router.refresh();
      }
    }
  };

  return (
    <Dialog
      open={mode !== null}
      onClose={onClose}
      title={mode === "request" ? "Request cancellation" : "Cancel this order?"}
      description={
        mode === "request"
          ? "Your order is already being prepared. Our team will review your request and stop it if they can."
          : paid
            ? `Your order will be cancelled and ${formatNaira(order.total)} refunded to your original payment method.`
            : "Your order will be cancelled and any reserved items released. You haven't been charged."
      }
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Keep order
          </Button>
          <Button variant="danger" onClick={submit} loading={submitting} data-testid="confirm-cancel">
            {mode === "request" ? "Send request" : "Cancel order"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <Select label="Reason" required value={preset} onChange={(e) => { setPreset(e.target.value); setErrors({}); }} error={preset === "__other" ? undefined : errors.reason} data-testid="cancel-reason">
          <option value="">Choose a reason</option>
          {REASON_PRESETS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
          <option value="__other">Something else</option>
        </Select>
        {preset && (
          <Textarea
            label={preset === "__other" ? "Tell us why" : "Anything else? (optional)"}
            required={preset === "__other"}
            rows={2}
            maxLength={250}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            error={preset === "__other" ? errors.reason : undefined}
            data-testid="cancel-details"
          />
        )}
      </div>
    </Dialog>
  );
}

const REASON_PRESETS = ["Ordered by mistake", "Found a better price", "Delivery takes too long", "Want to change items or address"];

function RefundDialog({ order, open, onClose }: { order: ActionOrder; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [scope, setScope] = useState<"order" | string>("order");
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const { errors, formError, submitting, run, clearField } = useApiForm();
  const delivered = order.status === "DELIVERED";
  const refundable = order.items.filter((i) => i.quantity - i.refundedQuantity > 0);
  const item = refundable.find((i) => i.id === scope);
  const maxQty = item ? item.quantity - item.refundedQuantity : 1;

  const submit = async () => {
    const res = await run(() =>
      api<{ id: string; reference: string; amount: number }>(`/api/v1/orders/${order.id}/refunds`, {
        body: { orderItemId: item ? item.id : null, quantity: item ? quantity : null, reason, description },
      }),
    );
    if (res) {
      toast({ tone: "success", title: "Refund requested", description: `${res.reference} · ${formatNaira(res.amount)}. We'll review it within 2 business days.` });
      onClose();
      router.push(`/account/refunds/${res.id}`);
      router.refresh();
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Request a refund"
      description={`Order ${order.reference}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={submit} loading={submitting} data-testid="submit-refund">
            Submit request
          </Button>
        </>
      }
    >
      <div className="space-y-4" data-testid="refund-form">
        {formError && <Alert tone="error">{formError}</Alert>}
        <Select
          label="What would you like refunded?"
          value={scope}
          onChange={(e) => {
            setScope(e.target.value);
            setQuantity(1);
            clearField("orderItemId");
          }}
          error={errors.orderItemId}
          data-testid="refund-scope"
        >
          <option value="order">The whole order</option>
          {refundable.map((i) => (
            <option key={i.id} value={i.id}>
              {i.productName} ({i.quantity - i.refundedQuantity} refundable)
            </option>
          ))}
        </Select>
        {item && maxQty > 1 && (
          <Select label="Quantity" value={String(quantity)} onChange={(e) => setQuantity(Number(e.target.value))} error={errors.quantity} data-testid="refund-quantity">
            {Array.from({ length: maxQty }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
        )}
        <Select label="Reason" required value={reason} onChange={(e) => { setReason(e.target.value); clearField("reason"); }} error={errors.reason} data-testid="refund-reason">
          <option value="">Choose a reason</option>
          {REFUND_REASONS.filter((r) => delivered || !r.deliveredOnly).map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </Select>
        <Textarea
          label="Describe the problem"
          required
          rows={4}
          maxLength={1000}
          value={description}
          onChange={(e) => { setDescription(e.target.value); clearField("description"); }}
          error={errors.description}
          hint="At least 10 characters. Photos can be shared through a support ticket."
          data-testid="refund-description"
        />
        <p className="text-xs text-slate-500">Approved refunds go back to your original payment method; wallet payments are refunded to your wallet.</p>
      </div>
    </Dialog>
  );
}
