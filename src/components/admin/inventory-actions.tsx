"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Bell, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/field";
import { Alert } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useApiForm } from "@/components/ui/use-api-form";
import { api } from "@/lib/client";

type Row = { id: string; name: string; sku: string; quantity: number; reserved: number; available: number; lowStockThreshold: number };

const TYPES = {
  STOCK_IN: { label: "Stock in (receive units)", qty: "Units received" },
  STOCK_OUT: { label: "Stock out (remove units)", qty: "Units removed" },
  ADJUSTMENT: { label: "Stock count (set on-hand quantity)", qty: "Counted on-hand quantity" },
} as const;

export function InventoryActions({ row }: { row: Row }) {
  const router = useRouter();
  const toast = useToast();
  const adjust = useApiForm();
  const thr = useApiForm();
  const [open, setOpen] = useState<"adjust" | "threshold" | null>(null);
  const [type, setType] = useState<keyof typeof TYPES>("STOCK_IN");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState("");
  const [threshold, setThreshold] = useState(String(row.lowStockThreshold));

  const n = Number(qty) || 0;
  const after = type === "STOCK_IN" ? row.quantity + n : type === "STOCK_OUT" ? row.quantity - n : n;

  const submitAdjust = async () => {
    const ok = await adjust.run(() => api(`/api/v1/admin/inventory/${row.id}/adjust`, { body: { type, quantity: qty === "" ? undefined : Number(qty), reason } }));
    if (ok) {
      toast({ tone: "success", title: "Stock updated", description: `${row.name}: ${row.quantity} → ${after} on hand` });
      setOpen(null);
      setQty("");
      setReason("");
      router.refresh();
    }
  };
  const submitThreshold = async () => {
    const ok = await thr.run(() => api(`/api/v1/admin/inventory/${row.id}/threshold`, { method: "PATCH", body: { lowStockThreshold: threshold === "" ? undefined : Number(threshold) } }));
    if (ok) {
      toast({ tone: "success", title: "Low-stock alert updated" });
      setOpen(null);
      router.refresh();
    }
  };

  return (
    <div className="flex justify-end gap-1">
      <Button size="sm" variant="outline" onClick={() => setOpen("adjust")} data-testid="inventory-adjust"><SlidersHorizontal className="h-4 w-4" /> Adjust</Button>
      <Button size="sm" variant="ghost" onClick={() => setOpen("threshold")} aria-label={`Low-stock alert for ${row.name}`} data-testid="inventory-threshold"><Bell className="h-4 w-4" /></Button>

      <Dialog
        open={open === "adjust"}
        onClose={() => !adjust.submitting && setOpen(null)}
        title="Adjust stock"
        description={`${row.name} (${row.sku})`}
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(null)} disabled={adjust.submitting}>Cancel</Button>
            <Button onClick={submitAdjust} loading={adjust.submitting} data-testid="inventory-adjust-submit">Save adjustment</Button>
          </>
        }
      >
        <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); submitAdjust(); }}>
          {adjust.formError && <Alert tone="error">{adjust.formError}</Alert>}
          <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-center text-xs text-slate-500">
            <div><p className="text-lg font-semibold text-slate-900">{row.quantity}</p>On hand</div>
            <div><p className="text-lg font-semibold text-slate-900">{row.reserved}</p>Reserved</div>
            <div><p className="text-lg font-semibold text-slate-900">{row.available}</p>Available</div>
          </div>
          <Select label="Type" value={type} onChange={(e) => setType(e.target.value as keyof typeof TYPES)} error={adjust.errors.type} data-testid="inventory-adjust-type">
            {Object.entries(TYPES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
          </Select>
          <Input label={TYPES[type].qty} type="number" min={0} required value={qty} onChange={(e) => { setQty(e.target.value); adjust.clearField("quantity"); }} error={adjust.errors.quantity} hint={qty !== "" ? `On hand after: ${after}${after < row.reserved ? ` (below the ${row.reserved} reserved units, not allowed)` : ""}` : undefined} data-testid="inventory-adjust-quantity" />
          <Input label="Reason" required value={reason} onChange={(e) => { setReason(e.target.value); adjust.clearField("reason"); }} error={adjust.errors.reason} placeholder="e.g. Supplier delivery PO-1182, damaged in warehouse, cycle count" data-testid="inventory-adjust-reason" />
        </form>
      </Dialog>

      <Dialog
        open={open === "threshold"}
        onClose={() => !thr.submitting && setOpen(null)}
        title="Low-stock alert"
        description={`Flag ${row.name} as low stock when available units fall to this level.`}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(null)} disabled={thr.submitting}>Cancel</Button>
            <Button onClick={submitThreshold} loading={thr.submitting} data-testid="inventory-threshold-submit">Save</Button>
          </>
        }
      >
        {thr.formError && <Alert tone="error" className="mb-3">{thr.formError}</Alert>}
        <Input label="Alert threshold (units)" type="number" min={0} value={threshold} onChange={(e) => setThreshold(e.target.value)} error={thr.errors.lowStockThreshold} />
      </Dialog>
    </div>
  );
}
