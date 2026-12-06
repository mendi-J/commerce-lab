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

      <section id="terms" className="mt-12 scroll-mt-24">
        <h2 className="text-xl font-semibold">Terms and conditions</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-slate-700">
          <li>CommerceLab is a demonstration store. Orders are not fulfilled and payments are simulated; no real money or goods change hands.</li>
          <li>You must provide accurate information when you register and keep your password private. You are responsible for activity on your account.</li>
          <li>Prices are in Nigerian Naira and include VAT where shown. Unpaid orders are cancelled automatically when the payment window ends.</li>
          <li>Orders can be cancelled before they are shipped; paid orders are refunded to the original payment method (wallet payments go back to your wallet). Refund requests are accepted within 14 days of delivery.</li>
          <li>Reviews must relate to products you bought and must not be abusive. We may hide reviews that break these rules.</li>
        </ul>
      </section>

      <section id="privacy" className="mt-10 scroll-mt-24">
        <h2 className="text-xl font-semibold">Privacy</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-slate-700">
          <li>We store your name, contact details, addresses, orders and support conversations to run your account.</li>
          <li>Passwords are hashed and never stored in plain text. Full card numbers and CVVs are never stored; only the card brand and last four digits are kept.</li>
          <li>Security-relevant activity (sign-ins, password changes, payments) is logged to protect your account. You can review it under Account › Activity.</li>
          <li>You control which notifications you receive under Account › Preferences, and you can request account deactivation at any time.</li>
        </ul>
      </section>
    </div>
  );
}
