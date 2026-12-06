import "server-only";
import { PDFDocument } from "./pdf";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { validationError } from "@/lib/errors";
import { parse } from "@/lib/validation";
import { available, stockState } from "./inventory";
import { REFUND_REASON_LABELS } from "./refunds";
import { TICKET_CATEGORY_LABELS } from "./support";

/**
 * Operational reports. Every report is computed from live records for a date range interpreted in
 * Africa/Lagos time (UTC+1, no daylight saving) and returns the same shape so one UI and one
 * exporter (CSV/PDF) can render all of them.
 */

export const REPORT_KEYS = ["sales", "revenue", "transactions", "orders", "customers", "products", "inventory", "refunds", "payment-methods", "support"] as const;
export type ReportKey = (typeof REPORT_KEYS)[number];

export const REPORT_META: Record<ReportKey, { title: string; description: string }> = {
  sales: { title: "Sales", description: "Paid orders by day: gross and net sales, discounts and units sold." },
  revenue: { title: "Revenue", description: "Money collected from successful payments, less completed refunds, with VAT and delivery fees." },
  transactions: { title: "Transactions", description: "Every payment attempt in the period with its outcome and failure reason." },
  orders: { title: "Orders", description: "Orders placed in the period, their fulfilment and payment status." },
  customers: { title: "Customers", description: "New and active customers, their orders and spend in the period." },
  products: { title: "Product performance", description: "Units sold and revenue per product from paid orders." },
  inventory: { title: "Inventory", description: "Current stock position per product and stock movements in the period." },
  refunds: { title: "Refunds", description: "Refund requests raised in the period, their outcome and processing time." },
  "payment-methods": { title: "Payment methods", description: "Usage, success rate and volume for each payment method." },
  support: { title: "Support performance", description: "Ticket volume, response and resolution times and satisfaction by agent." },
};

export type ColumnFormat = "text" | "naira" | "number" | "percent" | "date" | "datetime" | "status" | "hours";
export type ReportColumn = { key: string; label: string; format: ColumnFormat };
export type Cell = string | number | null;
export type ReportRow = Record<string, Cell>;
export type ReportChart = {
  type: "bar" | "line" | "hbar";
  title: string;
  xKey: string;
  format: "naira" | "number";
  series: { key: string; label: string }[];
  data: Record<string, string | number>[];
};
export type Report = {
  key: ReportKey;
  title: string;
  description: string;
  range: { from: string; to: string };
  generatedAt: string;
  summary: { label: string; value: number | string | null; format: ColumnFormat; hint?: string }[];
  chart: ReportChart | null;
  columns: ReportColumn[];
  rows: ReportRow[];
  totalRows: number;
  truncated: boolean;
  notes: string[];
};

export const MAX_ROWS = 1000;
const LAGOS_OFFSET_MS = 3600_000;
const DAY_MS = 86400_000;
const PAID = ["PAID", "PARTIALLY_REFUNDED", "REFUNDED"] as const;

// ───────────── Dates ─────────────

/** Calendar day (YYYY-MM-DD) of an instant in Lagos time. */
export const lagosDay = (d: Date) => new Date(d.getTime() + LAGOS_OFFSET_MS).toISOString().slice(0, 10);
const startOfLagosDay = (day: string) => new Date(`${day}T00:00:00.000+01:00`);
const endOfLagosDay = (day: string) => new Date(`${day}T23:59:59.999+01:00`);
const addDays = (day: string, n: number) => new Date(new Date(`${day}T00:00:00Z`).getTime() + n * DAY_MS).toISOString().slice(0, 10);

const dayString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD");
export const rangeSchema = z.object({ from: dayString.optional(), to: dayString.optional() });

export type Range = { from: string; to: string; start: Date; end: Date; days: number };

export function resolveRange(input: unknown): Range {
  const q = parse(rangeSchema, input);
  const to = q.to ?? lagosDay(new Date());
  const from = q.from ?? addDays(to, -29);
  if (Number.isNaN(startOfLagosDay(from).getTime()) || Number.isNaN(startOfLagosDay(to).getTime())) throw validationError({ from: "Enter a valid date" });
  if (from > to) throw validationError({ from: "Start date must be on or before the end date" });
  const days = Math.round((startOfLagosDay(to).getTime() - startOfLagosDay(from).getTime()) / DAY_MS) + 1;
  if (days > 366) throw validationError({ from: "Choose a range of at most 366 days" });
  return { from, to, start: startOfLagosDay(from), end: endOfLagosDay(to), days };
}

/** Bucket key for charts: daily up to ~4 months, monthly beyond. */
function bucketer(range: Range) {
  const monthly = range.days > 124;
  const key = (d: Date) => (monthly ? lagosDay(d).slice(0, 7) : lagosDay(d));
  const keys: string[] = [];
  if (monthly) {
    for (let day = range.from; day <= range.to; day = addDays(day, 1)) if (!keys.includes(day.slice(0, 7))) keys.push(day.slice(0, 7));
  } else {
    for (let day = range.from; day <= range.to; day = addDays(day, 1)) keys.push(day);
  }
  return { key, keys, label: monthly ? "Month" : "Date" };
}

// ───────────── Helpers ─────────────

const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const round1 = (n: number) => Math.round(n * 10) / 10;
const hoursBetween = (a: Date, b: Date) => (b.getTime() - a.getTime()) / 3600_000;
const avg = (xs: number[]) => (xs.length ? round1(xs.reduce((s, x) => s + x, 0) / xs.length) : null);
const name = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`;
const label = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");

function finish(key: ReportKey, range: Range, parts: Omit<Report, "key" | "title" | "description" | "range" | "generatedAt" | "totalRows" | "truncated"> & { rows: ReportRow[] }): Report {
  const totalRows = parts.rows.length;
  return {
    key,
    ...REPORT_META[key],
    range: { from: range.from, to: range.to },
    generatedAt: new Date().toISOString(),
    ...parts,
    rows: parts.rows.slice(0, MAX_ROWS),
    totalRows,
    truncated: totalRows > MAX_ROWS,
  };
}

// ───────────── Reports ─────────────

async function salesReport(range: Range): Promise<Report> {
  const orders = await prisma.order.findMany({
    where: { paidAt: { gte: range.start, lte: range.end }, paymentStatus: { in: [...PAID] } },
    select: { paidAt: true, subtotal: true, discountAmount: true, total: true, items: { select: { quantity: true } } },
  });
  const b = bucketer(range);
  const byDay = new Map(b.keys.map((k) => [k, { orders: 0, units: 0, gross: 0, discounts: 0, net: 0 }]));
  for (const o of orders) {
    const row = byDay.get(b.key(o.paidAt!));
    if (!row) continue;
    row.orders += 1;
    row.units += sum(o.items, (i) => i.quantity);
    row.gross += o.subtotal;
    row.discounts += o.discountAmount;
    row.net += o.subtotal - o.discountAmount;
  }
  const rows = [...byDay.entries()].map(([period, r]) => ({ period, ...r, aov: r.orders ? Math.round(r.net / r.orders) : 0 }));
  const net = sum(rows, (r) => r.net);
  const count = sum(rows, (r) => r.orders);
  return finish("sales", range, {
    summary: [
      { label: "Net sales", value: net, format: "naira", hint: "Item value after discounts, before VAT and delivery" },
      { label: "Gross sales", value: sum(rows, (r) => r.gross), format: "naira" },
      { label: "Paid orders", value: count, format: "number" },
      { label: "Average order value", value: count ? Math.round(net / count) : 0, format: "naira" },
      { label: "Units sold", value: sum(rows, (r) => r.units), format: "number" },
      { label: "Discounts given", value: sum(rows, (r) => r.discounts), format: "naira" },
    ],
    chart: { type: "bar", title: "Net sales", xKey: "period", format: "naira", series: [{ key: "net", label: "Net sales" }], data: rows.map((r) => ({ period: r.period, net: r.net })) },
    columns: [
      { key: "period", label: b.label, format: "date" },
      { key: "orders", label: "Paid orders", format: "number" },
      { key: "units", label: "Units", format: "number" },
      { key: "gross", label: "Gross sales", format: "naira" },
      { key: "discounts", label: "Discounts", format: "naira" },
      { key: "net", label: "Net sales", format: "naira" },
      { key: "aov", label: "Avg order value", format: "naira" },
    ],
    rows,
    notes: ["Orders count on the day their payment succeeded."],
  });
}

async function revenueReport(range: Range): Promise<Report> {
  const [payments, refunds, orders] = await Promise.all([
    prisma.payment.findMany({ where: { purpose: "ORDER", completedAt: { gte: range.start, lte: range.end }, status: { in: ["SUCCESSFUL", "REFUNDED"] } }, select: { completedAt: true, amount: true } }),
    prisma.refund.findMany({ where: { status: "COMPLETED", completedAt: { gte: range.start, lte: range.end } }, select: { completedAt: true, amount: true } }),
    prisma.order.findMany({ where: { paidAt: { gte: range.start, lte: range.end }, paymentStatus: { in: [...PAID] } }, select: { paidAt: true, tax: true, deliveryFee: true } }),
  ]);
  const b = bucketer(range);
  const byDay = new Map(b.keys.map((k) => [k, { collected: 0, refunded: 0, vat: 0, delivery: 0 }]));
  for (const p of payments) {
    const r = byDay.get(b.key(p.completedAt!));
    if (r) r.collected += p.amount;
  }
  for (const f of refunds) {
    const r = byDay.get(b.key(f.completedAt!));
    if (r) r.refunded += f.amount;
  }
  for (const o of orders) {
    const r = byDay.get(b.key(o.paidAt!));
    if (r) {
      r.vat += o.tax;
      r.delivery += o.deliveryFee;
    }
  }
  const rows = [...byDay.entries()].map(([period, r]) => ({ period, ...r, net: r.collected - r.refunded }));
  return finish("revenue", range, {
    summary: [
      { label: "Net revenue", value: sum(rows, (r) => r.net), format: "naira", hint: "Collected minus completed refunds" },
      { label: "Collected", value: sum(rows, (r) => r.collected), format: "naira" },
      { label: "Refunded", value: sum(rows, (r) => r.refunded), format: "naira" },
      { label: "VAT collected", value: sum(rows, (r) => r.vat), format: "naira" },
      { label: "Delivery fees", value: sum(rows, (r) => r.delivery), format: "naira" },
    ],
    chart: {
      type: "line",
      title: "Collected and refunded",
      xKey: "period",
      format: "naira",
      series: [
        { key: "collected", label: "Collected" },
        { key: "refunded", label: "Refunded" },
      ],
      data: rows.map((r) => ({ period: r.period, collected: r.collected, refunded: r.refunded })),
    },
    columns: [
      { key: "period", label: b.label, format: "date" },
      { key: "collected", label: "Collected", format: "naira" },
      { key: "refunded", label: "Refunded", format: "naira" },
      { key: "net", label: "Net revenue", format: "naira" },
      { key: "vat", label: "VAT", format: "naira" },
      { key: "delivery", label: "Delivery fees", format: "naira" },
    ],
    rows,
    notes: ["Wallet top-ups are excluded: they are customer balances, not revenue."],
  });
}

async function transactionsReport(range: Range): Promise<Report> {
  const payments = await prisma.payment.findMany({
    where: { createdAt: { gte: range.start, lte: range.end } },
    orderBy: { createdAt: "desc" },
    select: { reference: true, createdAt: true, method: true, purpose: true, status: true, amount: true, failureReason: true, retryOfId: true, user: { select: { firstName: true, lastName: true, email: true } }, order: { select: { reference: true } } },
  });
  const counts = new Map<string, number>();
  for (const p of payments) counts.set(p.status, (counts.get(p.status) ?? 0) + 1);
  const ok = payments.filter((p) => p.status === "SUCCESSFUL" || p.status === "REFUNDED");
  const failed = payments.filter((p) => p.status === "FAILED");
  const settled = ok.length + failed.length;
  return finish("transactions", range, {
    summary: [
      { label: "Transactions", value: payments.length, format: "number" },
      { label: "Successful", value: ok.length, format: "number" },
      { label: "Failed", value: failed.length, format: "number" },
      { label: "Success rate", value: pct(ok.length, settled), format: "percent", hint: "Of transactions that reached a final outcome" },
      { label: "Successful volume", value: sum(ok, (p) => p.amount), format: "naira" },
      { label: "Retries", value: payments.filter((p) => p.retryOfId).length, format: "number" },
    ],
    chart: {
      type: "bar",
      title: "Transactions by status",
      xKey: "status",
      format: "number",
      series: [{ key: "count", label: "Transactions" }],
      data: ["SUCCESSFUL", "FAILED", "PENDING", "PROCESSING", "INITIATED", "CANCELLED", "REFUNDED", "REVERSED"].filter((s) => counts.get(s)).map((s) => ({ status: label(s), count: counts.get(s)! })),
    },
    columns: [
      { key: "reference", label: "Reference", format: "text" },
      { key: "createdAt", label: "Date", format: "datetime" },
      { key: "customer", label: "Customer", format: "text" },
      { key: "order", label: "Order", format: "text" },
      { key: "method", label: "Method", format: "text" },
      { key: "purpose", label: "Purpose", format: "text" },
      { key: "status", label: "Status", format: "status" },
      { key: "amount", label: "Amount", format: "naira" },
      { key: "failure", label: "Failure reason", format: "text" },
    ],
    rows: payments.map((p) => ({
      reference: p.reference,
      createdAt: p.createdAt.toISOString(),
      customer: `${name(p.user)} (${p.user.email})`,
      order: p.order?.reference ?? null,
      method: label(p.method),
      purpose: p.purpose === "ORDER" ? "Order" : "Wallet funding",
      status: p.status,
      amount: p.amount,
      failure: p.failureReason,
    })),
    notes: [],
  });
}

async function ordersReport(range: Range): Promise<Report> {
  const orders = await prisma.order.findMany({
    where: { createdAt: { gte: range.start, lte: range.end } },
    orderBy: { createdAt: "desc" },
    select: { id: true, reference: true, createdAt: true, status: true, paymentStatus: true, deliveryMethod: true, total: true, discountCode: true, user: { select: { firstName: true, lastName: true, email: true } }, items: { select: { quantity: true } } },
  });
  const counts = new Map<string, number>();
  for (const o of orders) counts.set(o.status, (counts.get(o.status) ?? 0) + 1);
  const paid = orders.filter((o) => (PAID as readonly string[]).includes(o.paymentStatus));
  const cancelled = counts.get("CANCELLED") ?? 0;
  return finish("orders", range, {
    summary: [
      { label: "Orders placed", value: orders.length, format: "number" },
      { label: "Paid", value: paid.length, format: "number" },
      { label: "Delivered", value: counts.get("DELIVERED") ?? 0, format: "number" },
      { label: "Cancelled", value: cancelled, format: "number" },
      { label: "Cancellation rate", value: pct(cancelled, orders.length), format: "percent" },
      { label: "Average paid order", value: paid.length ? Math.round(sum(paid, (o) => o.total) / paid.length) : 0, format: "naira" },
    ],
    chart: {
      type: "hbar",
      title: "Orders by status",
      xKey: "status",
      format: "number",
      series: [{ key: "count", label: "Orders" }],
      data: [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([s, c]) => ({ status: label(s), count: c })),
    },
    columns: [
      { key: "reference", label: "Order", format: "text" },
      { key: "createdAt", label: "Placed", format: "datetime" },
      { key: "customer", label: "Customer", format: "text" },
      { key: "items", label: "Items", format: "number" },
      { key: "status", label: "Status", format: "status" },
      { key: "paymentStatus", label: "Payment", format: "status" },
      { key: "delivery", label: "Delivery", format: "text" },
      { key: "discount", label: "Discount code", format: "text" },
      { key: "total", label: "Total", format: "naira" },
    ],
    rows: orders.map((o) => ({
      reference: o.reference,
      createdAt: o.createdAt.toISOString(),
      customer: `${name(o.user)} (${o.user.email})`,
      items: sum(o.items, (i) => i.quantity),
      status: o.status,
      paymentStatus: o.paymentStatus,
      delivery: label(o.deliveryMethod),
      discount: o.discountCode,
      total: o.total,
    })),
    notes: [],
  });
}

async function customersReport(range: Range): Promise<Report> {
  const customers = await prisma.user.findMany({
    where: {
      role: { name: "CUSTOMER" },
      OR: [{ createdAt: { gte: range.start, lte: range.end } }, { orders: { some: { createdAt: { gte: range.start, lte: range.end } } } }],
    },
    select: {
      firstName: true,
      lastName: true,
      email: true,
      createdAt: true,
      status: true,
      emailVerifiedAt: true,
      orders: { select: { createdAt: true, total: true, paymentStatus: true }, orderBy: { createdAt: "desc" } },
    },
  });
  const b = bucketer(range);
  const signups = new Map(b.keys.map((k) => [k, 0]));
  const rows = customers.map((c) => {
    const inRange = c.orders.filter((o) => o.createdAt >= range.start && o.createdAt <= range.end);
    const paidInRange = inRange.filter((o) => (PAID as readonly string[]).includes(o.paymentStatus));
    const paidEver = c.orders.filter((o) => (PAID as readonly string[]).includes(o.paymentStatus));
    if (c.createdAt >= range.start && c.createdAt <= range.end) {
      const k = b.key(c.createdAt);
      signups.set(k, (signups.get(k) ?? 0) + 1);
    }
    return {
      customer: name(c),
      email: c.email,
      registered: c.createdAt.toISOString(),
      status: c.status,
      verified: c.emailVerifiedAt ? "Yes" : "No",
      orders: inRange.length,
      spend: sum(paidInRange, (o) => o.total),
      lifetimeOrders: paidEver.length,
      lastOrder: c.orders[0]?.createdAt.toISOString() ?? null,
      _new: c.createdAt >= range.start,
      _returning: paidInRange.length > 0 && paidEver.length > paidInRange.length,
    };
  });
  rows.sort((a, b) => b.spend - a.spend);
  const active = rows.filter((r) => r.spend > 0);
  return finish("customers", range, {
    summary: [
      { label: "New customers", value: rows.filter((r) => r._new).length, format: "number" },
      { label: "Purchasing customers", value: active.length, format: "number", hint: "With at least one paid order in the period" },
      { label: "Returning customers", value: rows.filter((r) => r._returning).length, format: "number", hint: "Purchasing customers who had paid before" },
      { label: "Spend per purchasing customer", value: active.length ? Math.round(sum(active, (r) => r.spend) / active.length) : 0, format: "naira" },
      { label: "Verified email", value: pct(rows.filter((r) => r.verified === "Yes").length, rows.length), format: "percent" },
    ],
    chart: { type: "bar", title: "New customer sign-ups", xKey: "period", format: "number", series: [{ key: "count", label: "Sign-ups" }], data: [...signups.entries()].map(([period, count]) => ({ period, count })) },
    columns: [
      { key: "customer", label: "Customer", format: "text" },
      { key: "email", label: "Email", format: "text" },
      { key: "registered", label: "Registered", format: "date" },
      { key: "status", label: "Status", format: "status" },
      { key: "verified", label: "Verified", format: "text" },
      { key: "orders", label: "Orders in period", format: "number" },
      { key: "spend", label: "Paid spend", format: "naira" },
      { key: "lifetimeOrders", label: "Lifetime paid orders", format: "number" },
      { key: "lastOrder", label: "Last order", format: "date" },
    ],
    rows: rows.map(({ _new, _returning, ...r }) => (void _new, void _returning, r)),
    notes: ["Includes customers who registered or placed an order in the period. Test Lab customers (testlab+…@commercelab.test) are real accounts and are included."],
  });
}

async function productsReport(range: Range): Promise<Report> {
  const items = await prisma.orderItem.findMany({
    where: { order: { paidAt: { gte: range.start, lte: range.end }, paymentStatus: { in: [...PAID] } } },
    select: { productId: true, productName: true, sku: true, quantity: true, lineTotal: true, refundedQuantity: true, unitPrice: true },
  });
  const byProduct = new Map<string, { name: string; sku: string; units: number; revenue: number; refundedUnits: number; orders: number }>();
  for (const i of items) {
    const p = byProduct.get(i.productId) ?? { name: i.productName, sku: i.sku, units: 0, revenue: 0, refundedUnits: 0, orders: 0 };
    p.units += i.quantity;
    p.revenue += i.lineTotal;
    p.refundedUnits += i.refundedQuantity;
    p.orders += 1;
    byProduct.set(i.productId, p);
  }
  const products = await prisma.product.findMany({
    where: { id: { in: [...byProduct.keys()] } },
    select: { id: true, category: { select: { name: true } }, rating: true, reviewCount: true, viewCount: true, status: true },
  });
  const info = new Map(products.map((p) => [p.id, p]));
  const rows = [...byProduct.entries()]
    .map(([id, p]) => {
      const meta = info.get(id);
      return {
        product: p.name,
        sku: p.sku,
        category: meta?.category.name ?? null,
        orders: p.orders,
        units: p.units,
        revenue: p.revenue,
        refundedUnits: p.refundedUnits,
        refundRate: pct(p.refundedUnits, p.units),
        views: meta?.viewCount ?? 0,
        rating: meta?.reviewCount ? round1(meta.rating) : null,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);
  const revenue = sum(rows, (r) => r.revenue);
  return finish("products", range, {
    summary: [
      { label: "Products sold", value: rows.length, format: "number" },
      { label: "Units sold", value: sum(rows, (r) => r.units), format: "number" },
      { label: "Item revenue", value: revenue, format: "naira", hint: "Line totals before order-level discounts" },
      { label: "Top product", value: rows[0]?.product ?? "—", format: "text" },
      { label: "Units refunded", value: sum(rows, (r) => r.refundedUnits), format: "number" },
    ],
    chart: { type: "hbar", title: "Top 10 products by revenue", xKey: "product", format: "naira", series: [{ key: "revenue", label: "Revenue" }], data: rows.slice(0, 10).map((r) => ({ product: r.product, revenue: r.revenue })) },
    columns: [
      { key: "product", label: "Product", format: "text" },
      { key: "sku", label: "SKU", format: "text" },
      { key: "category", label: "Category", format: "text" },
      { key: "orders", label: "Orders", format: "number" },
      { key: "units", label: "Units", format: "number" },
      { key: "revenue", label: "Revenue", format: "naira" },
      { key: "refundedUnits", label: "Refunded units", format: "number" },
      { key: "refundRate", label: "Refund rate", format: "percent" },
      { key: "views", label: "Views (all time)", format: "number" },
      { key: "rating", label: "Rating", format: "number" },
    ],
    rows,
    notes: [],
  });
}

async function inventoryReport(range: Range): Promise<Report> {
  const [products, moves] = await Promise.all([
    prisma.product.findMany({
      where: { status: { not: "ARCHIVED" } },
      select: { id: true, name: true, sku: true, effectivePrice: true, status: true, category: { select: { name: true } }, inventory: { select: { quantity: true, reserved: true, lowStockThreshold: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.inventoryMovement.groupBy({ by: ["productId", "type"], where: { createdAt: { gte: range.start, lte: range.end } }, _sum: { quantity: true } }),
  ]);
  const moveMap = new Map<string, { in: number; out: number }>();
  for (const m of moves) {
    const q = m._sum.quantity ?? 0;
    const e = moveMap.get(m.productId) ?? { in: 0, out: 0 };
    if (m.type === "STOCK_IN" || m.type === "RETURN") e.in += Math.abs(q);
    else if (m.type === "SALE" || m.type === "STOCK_OUT") e.out += Math.abs(q);
    else if (m.type === "ADJUSTMENT") {
      if (q >= 0) e.in += q;
      else e.out += -q;
    }
    moveMap.set(m.productId, e);
  }
  const rows = products.map((p) => {
    const avail = available(p.inventory);
    const state: string = stockState(p.inventory);
    const mv = moveMap.get(p.id) ?? { in: 0, out: 0 };
    return {
      product: p.name,
      sku: p.sku,
      category: p.category.name,
      onHand: p.inventory?.quantity ?? 0,
      reserved: p.inventory?.reserved ?? 0,
      available: avail,
      threshold: p.inventory?.lowStockThreshold ?? 0,
      state,
      value: avail * p.effectivePrice,
      unitsIn: mv.in,
      unitsOut: mv.out,
    };
  });
  rows.sort((a, b) => a.available - b.available);
  const byCategory = new Map<string, number>();
  for (const r of rows) byCategory.set(r.category, (byCategory.get(r.category) ?? 0) + r.available);
  return finish("inventory", range, {
    summary: [
      { label: "Products tracked", value: rows.length, format: "number" },
      { label: "Low stock", value: rows.filter((r) => r.state === "LOW_STOCK").length, format: "number" },
      { label: "Out of stock", value: rows.filter((r) => r.state === "OUT_OF_STOCK").length, format: "number" },
      { label: "Stock value", value: sum(rows, (r) => r.value), format: "naira", hint: "Available units at current selling price" },
      { label: "Units received", value: sum(rows, (r) => r.unitsIn), format: "number", hint: "Stock-ins, returns and positive adjustments in the period" },
      { label: "Units sold", value: sum(rows, (r) => r.unitsOut), format: "number", hint: "Sales, stock-outs and negative adjustments in the period" },
    ],
    chart: { type: "hbar", title: "Available units by category", xKey: "category", format: "number", series: [{ key: "units", label: "Available units" }], data: [...byCategory.entries()].sort((a, b) => b[1] - a[1]).map(([category, units]) => ({ category, units })) },
    columns: [
      { key: "product", label: "Product", format: "text" },
      { key: "sku", label: "SKU", format: "text" },
      { key: "category", label: "Category", format: "text" },
      { key: "onHand", label: "On hand", format: "number" },
      { key: "reserved", label: "Reserved", format: "number" },
      { key: "available", label: "Available", format: "number" },
      { key: "threshold", label: "Low-stock at", format: "number" },
      { key: "state", label: "State", format: "status" },
      { key: "value", label: "Stock value", format: "naira" },
      { key: "unitsIn", label: "In (period)", format: "number" },
      { key: "unitsOut", label: "Out (period)", format: "number" },
    ],
    rows,
    notes: ["Stock levels are a current snapshot; only the movement columns depend on the date range."],
  });
}

async function refundsReport(range: Range): Promise<Report> {
  const refunds = await prisma.refund.findMany({
    where: { createdAt: { gte: range.start, lte: range.end } },
    orderBy: { createdAt: "desc" },
    select: {
      reference: true,
      createdAt: true,
      completedAt: true,
      reviewedAt: true,
      amount: true,
      reason: true,
      status: true,
      order: { select: { reference: true } },
      user: { select: { firstName: true, lastName: true, email: true } },
      reviewedBy: { select: { firstName: true, lastName: true } },
      payment: { select: { method: true } },
    },
  });
  const byReason = new Map<string, number>();
  for (const r of refunds) byReason.set(r.reason, (byReason.get(r.reason) ?? 0) + 1);
  const completed = refunds.filter((r) => r.status === "COMPLETED");
  const decided = refunds.filter((r) => ["COMPLETED", "REJECTED", "APPROVED", "PROCESSING", "FAILED"].includes(r.status));
  const pending = refunds.filter((r) => ["REQUESTED", "UNDER_REVIEW"].includes(r.status));
  const turnaround = completed.filter((r) => r.completedAt).map((r) => hoursBetween(r.createdAt, r.completedAt!));
  return finish("refunds", range, {
    summary: [
      { label: "Refund requests", value: refunds.length, format: "number" },
      { label: "Refunded amount", value: sum(completed, (r) => r.amount), format: "naira" },
      { label: "Awaiting decision", value: pending.length, format: "number" },
      { label: "Rejection rate", value: pct(refunds.filter((r) => r.status === "REJECTED").length, decided.length), format: "percent" },
      { label: "Average turnaround", value: avg(turnaround), format: "hours", hint: "Request to completion" },
    ],
    chart: {
      type: "hbar",
      title: "Requests by reason",
      xKey: "reason",
      format: "number",
      series: [{ key: "count", label: "Requests" }],
      data: [...byReason.entries()].sort((a, b) => b[1] - a[1]).map(([reason, count]) => ({ reason: REFUND_REASON_LABELS[reason as keyof typeof REFUND_REASON_LABELS] ?? reason, count })),
    },
    columns: [
      { key: "reference", label: "Refund", format: "text" },
      { key: "createdAt", label: "Requested", format: "datetime" },
      { key: "order", label: "Order", format: "text" },
      { key: "customer", label: "Customer", format: "text" },
      { key: "reason", label: "Reason", format: "text" },
      { key: "method", label: "Paid with", format: "text" },
      { key: "status", label: "Status", format: "status" },
      { key: "amount", label: "Amount", format: "naira" },
      { key: "reviewer", label: "Reviewed by", format: "text" },
      { key: "turnaround", label: "Turnaround", format: "hours" },
    ],
    rows: refunds.map((r) => ({
      reference: r.reference,
      createdAt: r.createdAt.toISOString(),
      order: r.order.reference,
      customer: `${name(r.user)} (${r.user.email})`,
      reason: REFUND_REASON_LABELS[r.reason],
      method: label(r.payment.method),
      status: r.status,
      amount: r.amount,
      reviewer: r.reviewedBy ? name(r.reviewedBy) : r.status === "COMPLETED" && !r.reviewedAt ? "Automatic" : null,
      turnaround: r.completedAt ? round1(hoursBetween(r.createdAt, r.completedAt)) : null,
    })),
    notes: [],
  });
}

async function paymentMethodsReport(range: Range): Promise<Report> {
  const payments = await prisma.payment.findMany({
    where: { createdAt: { gte: range.start, lte: range.end } },
    select: { method: true, status: true, amount: true, purpose: true },
  });
  const methods = ["CARD", "BANK_TRANSFER", "USSD", "WALLET"] as const;
  const rows = methods.map((m) => {
    const ps = payments.filter((p) => p.method === m);
    const ok = ps.filter((p) => p.status === "SUCCESSFUL" || p.status === "REFUNDED");
    const failed = ps.filter((p) => p.status === "FAILED");
    return {
      method: label(m),
      attempts: ps.length,
      successful: ok.length,
      failed: failed.length,
      abandoned: ps.filter((p) => p.status === "CANCELLED").length,
      successRate: pct(ok.length, ok.length + failed.length),
      volume: sum(ok, (p) => p.amount),
      average: ok.length ? Math.round(sum(ok, (p) => p.amount) / ok.length) : 0,
      share: pct(ps.length, payments.length),
    };
  });
  const top = [...rows].sort((a, b) => b.attempts - a.attempts)[0];
  const best = [...rows].filter((r) => r.successful + r.failed > 0).sort((a, b) => b.successRate - a.successRate)[0];
  return finish("payment-methods", range, {
    summary: [
      { label: "Successful volume", value: sum(rows, (r) => r.volume), format: "naira" },
      { label: "Most used", value: top?.attempts ? top.method : "—", format: "text" },
      { label: "Highest success rate", value: best ? `${best.method} (${best.successRate}%)` : "—", format: "text" },
      { label: "Attempts", value: payments.length, format: "number" },
    ],
    chart: { type: "bar", title: "Successful volume by method", xKey: "method", format: "naira", series: [{ key: "volume", label: "Volume" }], data: rows.map((r) => ({ method: r.method, volume: r.volume })) },
    columns: [
      { key: "method", label: "Method", format: "text" },
      { key: "attempts", label: "Attempts", format: "number" },
      { key: "share", label: "Share of attempts", format: "percent" },
      { key: "successful", label: "Successful", format: "number" },
      { key: "failed", label: "Failed", format: "number" },
      { key: "abandoned", label: "Cancelled", format: "number" },
      { key: "successRate", label: "Success rate", format: "percent" },
      { key: "volume", label: "Volume", format: "naira" },
      { key: "average", label: "Average payment", format: "naira" },
    ],
    rows,
    notes: ["Includes order payments and wallet top-ups."],
  });
}

async function supportReport(range: Range): Promise<Report> {
  const tickets = await prisma.supportTicket.findMany({
    where: { createdAt: { gte: range.start, lte: range.end } },
    select: {
      createdAt: true,
      resolvedAt: true,
      status: true,
      category: true,
      escalatedAt: true,
      satisfactionRating: true,
      reopenCount: true,
      assignedAgent: { select: { id: true, firstName: true, lastName: true } },
      messages: { where: { kind: "MESSAGE" }, orderBy: { createdAt: "asc" }, select: { createdAt: true, author: { select: { role: { select: { name: true } } } } } },
    },
  });
  const firstResponse = (t: (typeof tickets)[number]) => {
    const m = t.messages.find((x) => x.author && x.author.role.name !== "CUSTOMER");
    return m ? hoursBetween(t.createdAt, m.createdAt) : null;
  };
  const agents = new Map<string, { agent: string; tickets: typeof tickets }>();
  for (const t of tickets) {
    const id = t.assignedAgent?.id ?? "unassigned";
    const e = agents.get(id) ?? { agent: t.assignedAgent ? name(t.assignedAgent) : "Unassigned", tickets: [] };
    e.tickets.push(t);
    agents.set(id, e);
  }
  const stats = (ts: typeof tickets) => {
    const resolved = ts.filter((t) => t.resolvedAt);
    const ratings = ts.map((t) => t.satisfactionRating).filter((r): r is number => r != null);
    return {
      tickets: ts.length,
      open: ts.filter((t) => !["RESOLVED", "CLOSED"].includes(t.status)).length,
      resolved: resolved.length,
      escalated: ts.filter((t) => t.escalatedAt).length,
      reopened: ts.filter((t) => t.reopenCount > 0).length,
      firstResponse: avg(ts.map(firstResponse).filter((x): x is number => x != null)),
      resolution: avg(resolved.map((t) => hoursBetween(t.createdAt, t.resolvedAt!))),
      csat: ratings.length ? round1(ratings.reduce((s, r) => s + r, 0) / ratings.length) : null,
      ratings: ratings.length,
    };
  };
  const rows = [...agents.values()].map((a) => ({ agent: a.agent, ...stats(a.tickets) })).sort((a, b) => b.tickets - a.tickets);
  const all = stats(tickets);
  const byCategory = new Map<string, number>();
  for (const t of tickets) byCategory.set(t.category, (byCategory.get(t.category) ?? 0) + 1);
  return finish("support", range, {
    summary: [
      { label: "Tickets created", value: all.tickets, format: "number" },
      { label: "Resolved", value: all.resolved, format: "number" },
      { label: "Still open", value: all.open, format: "number" },
      { label: "Avg first response", value: all.firstResponse, format: "hours" },
      { label: "Avg resolution time", value: all.resolution, format: "hours" },
      { label: "Satisfaction", value: all.csat == null ? "—" : `${all.csat} / 5`, format: "text", hint: `${all.ratings} rating${all.ratings === 1 ? "" : "s"}` },
    ],
    chart: {
      type: "hbar",
      title: "Tickets by category",
      xKey: "category",
      format: "number",
      series: [{ key: "count", label: "Tickets" }],
      data: [...byCategory.entries()].sort((a, b) => b[1] - a[1]).map(([c, count]) => ({ category: TICKET_CATEGORY_LABELS[c as keyof typeof TICKET_CATEGORY_LABELS] ?? c, count })),
    },
    columns: [
      { key: "agent", label: "Agent", format: "text" },
      { key: "tickets", label: "Tickets", format: "number" },
      { key: "open", label: "Open", format: "number" },
      { key: "resolved", label: "Resolved", format: "number" },
      { key: "escalated", label: "Escalated", format: "number" },
      { key: "reopened", label: "Reopened", format: "number" },
      { key: "firstResponse", label: "Avg first response", format: "hours" },
      { key: "resolution", label: "Avg resolution", format: "hours" },
      { key: "csat", label: "Avg rating", format: "number" },
      { key: "ratings", label: "Ratings", format: "number" },
    ],
    rows,
    notes: ["Covers tickets created in the period. Response time is to the first staff reply visible to the customer."],
  });
}

const BUILDERS: Record<ReportKey, (r: Range) => Promise<Report>> = {
  sales: salesReport,
  revenue: revenueReport,
  transactions: transactionsReport,
  orders: ordersReport,
  customers: customersReport,
  products: productsReport,
  inventory: inventoryReport,
  refunds: refundsReport,
  "payment-methods": paymentMethodsReport,
  support: supportReport,
};

export const isReportKey = (k: string): k is ReportKey => (REPORT_KEYS as readonly string[]).includes(k);

export async function buildReport(key: ReportKey, query: unknown): Promise<Report> {
  return BUILDERS[key](resolveRange(query));
}

// ───────────── Export ─────────────

const STATUS_TEXT = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");

/** Plain-text cell value for exports. Money stays a whole-Naira number in CSV so spreadsheets can sum it. */
function exportValue(v: Cell, format: ColumnFormat, forPdf: boolean): string {
  if (v === null || v === undefined || v === "") return forPdf ? "—" : "";
  switch (format) {
    case "naira":
      return forPdf ? `NGN ${Math.round(Number(v)).toLocaleString("en-NG")}` : String(Math.round(Number(v)));
    case "percent":
      return forPdf ? `${v}%` : String(v);
    case "hours":
      return forPdf ? `${v} h` : String(v);
    case "date":
      return typeof v === "string" && v.length > 10 ? lagosDay(new Date(v)) : String(v);
    case "datetime":
      return new Date(String(v)).toLocaleString("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" });
    case "status":
      return STATUS_TEXT(String(v));
    case "number":
      return forPdf && typeof v === "number" ? v.toLocaleString("en-NG") : String(v);
    default:
      return String(v);
  }
}

/** RFC 4180 CSV. Leading =,+,-,@ are prefixed with ' so spreadsheet apps don't treat cells as formulas. */
export function toCsv(report: Report): string {
  const esc = (s: string) => {
    const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const header = report.columns.map((c) => esc(c.format === "naira" ? `${c.label} (NGN)` : c.format === "percent" ? `${c.label} (%)` : c.format === "hours" ? `${c.label} (hours)` : c.label));
  const lines = [header.join(",")];
  for (const row of report.rows) lines.push(report.columns.map((c) => esc(exportValue(row[c.key] ?? null, c.format, false))).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

export function toPdf(report: Report): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 40, info: { Title: `${report.title} report ${report.range.from} to ${report.range.to}`, Author: "CommerceLab" }, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const left = 40;
    const width = doc.page.width - 80;
    const bottom = doc.page.height - 50;

    doc.fontSize(9).fillColor("#64748b").text("CommerceLab", left, 40);
    doc.fontSize(18).fillColor("#0f172a").text(`${report.title} report`, left, doc.y + 2);
    doc.fontSize(10).fillColor("#475569").text(`${report.range.from} to ${report.range.to} (Africa/Lagos) · generated ${new Date(report.generatedAt).toLocaleString("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" })}`);
    doc.moveDown(0.8);

    // Summary figures, four per line.
    const perLine = 4;
    const cellW = width / perLine;
    for (let start = 0; start < report.summary.length; start += perLine) {
      const y = doc.y;
      report.summary.slice(start, start + perLine).forEach((s, col) => {
        doc.fontSize(8).fillColor("#64748b").text(s.label, left + col * cellW, y, { width: cellW - 10, lineBreak: false, ellipsis: true });
        doc.fontSize(13).fillColor("#0f172a").text(s.value === null ? "—" : exportValue(s.value as Cell, s.format, true), left + col * cellW, y + 11, { width: cellW - 10, lineBreak: false, ellipsis: true });
      });
      doc.y = y + 34;
    }
    doc.moveDown(0.6);

    // Column widths: proportional to content length, clamped.
    const cols = report.columns;
    const sample = report.rows.slice(0, 200);
    const weights = cols.map((c) => Math.min(c.key === "reference" ? 25 : 22, Math.max(Math.min(c.label.length, 14), ...sample.map((r) => exportValue(r[c.key] ?? null, c.format, true).length), 4)));
    const total = weights.reduce((s, w) => s + w, 0);
    const widths = weights.map((w) => (w / total) * width);
    const right = (c: ReportColumn) => ["naira", "number", "percent", "hours"].includes(c.format);
    /** Shorten to fit one line of the given width at the current font size. */
    const fit = (text: string, w: number) => {
      if (doc.widthOfString(text) <= w) return text;
      let t = text;
      while (t.length > 1 && doc.widthOfString(`${t}…`) > w) t = t.slice(0, -1);
      return `${t}…`;
    };

    const header = () => {
      const y = doc.y;
      doc.fontSize(7.5).fillColor("#475569");
      let x = left;
      cols.forEach((c, i) => {
        doc.text(fit(c.label.toUpperCase(), widths[i] - 4), x + 2, y, { width: widths[i] - 4, align: right(c) ? "right" : "left", lineBreak: false });
        x += widths[i];
      });
      doc.moveTo(left, y + 12).lineTo(left + width, y + 12).strokeColor("#cbd5e1").lineWidth(0.7).stroke();
      doc.y = y + 16;
    };
    header();
    doc.fontSize(8).fillColor("#0f172a");
    if (!report.rows.length) doc.fillColor("#64748b").text("No records in this period.", left, doc.y + 4);
    report.rows.forEach((row, idx) => {
      if (doc.y + 14 > bottom) {
        doc.addPage();
        doc.y = 40;
        header();
      }
      const y = doc.y;
      if (idx % 2 === 1) doc.rect(left, y - 2, width, 13).fill("#f8fafc");
      doc.fontSize(8).fillColor("#0f172a");
      let x = left;
      cols.forEach((c, i) => {
        doc.text(fit(exportValue(row[c.key] ?? null, c.format, true), widths[i] - 4), x + 2, y, { width: widths[i] - 4, align: right(c) ? "right" : "left", lineBreak: false });
        x += widths[i];
      });
      doc.y = y + 13;
    });
    if (report.truncated) doc.moveDown(0.5).fontSize(8).fillColor("#b45309").text(`Showing the first ${report.rows.length} of ${report.totalRows} rows. Export CSV for a narrower date range to see everything.`, left);
    for (const n of report.notes) doc.moveDown(0.3).fontSize(8).fillColor("#64748b").text(n, left, doc.y, { width });

    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      // Writing below the bottom margin would make pdfkit start a new page.
      doc.page.margins.bottom = 0;
      doc.fontSize(7).fillColor("#94a3b8").text(`CommerceLab · ${report.title} report · page ${i + 1} of ${range.count} · amounts in NGN · simulated data`, left, doc.page.height - 30, { width, align: "center", lineBreak: false });
    }
    doc.end();
  });
}
