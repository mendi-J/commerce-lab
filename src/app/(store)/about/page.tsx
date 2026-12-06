import type { Metadata } from "next";
import { Card } from "@/components/ui/misc";

export const metadata: Metadata = { title: "About" };

export default function AboutPage() {
  return (
    <div className="container-page max-w-3xl py-12">
      <h1 className="text-3xl font-semibold tracking-tight">About CommerceLab</h1>
      <p className="mt-4 text-slate-700">CommerceLab is a full-featured online marketplace for electronics, phones, computers, fashion, home goods, groceries, beauty and sports gear, serving customers across Nigeria.</p>
      <p className="mt-3 text-slate-700">It is built as a realistic sandbox: every journey — registration, onboarding, shopping, checkout, payments, delivery, refunds and support — runs on real application logic and a real database. Payments are processed by a built-in simulator, so no real money ever moves.</p>
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {[["74+", "Products"], ["9", "Categories"], ["4", "Payment methods"]].map(([n, l]) => (
          <Card key={l} className="p-5 text-center">
            <p className="text-3xl font-semibold text-brand-700">{n}</p>
            <p className="text-sm text-slate-500">{l}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
