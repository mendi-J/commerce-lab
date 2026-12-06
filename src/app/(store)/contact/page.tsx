import type { Metadata } from "next";
import { Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Contact us" };

export default function ContactPage() {
  return (
    <div className="container-page max-w-4xl py-12">
      <h1 className="text-3xl font-semibold tracking-tight">Contact us</h1>
      <p className="mt-2 text-slate-600">The fastest way to get help with an order or payment is to open a support ticket from your account.</p>
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <Card className="p-6">
          <MessageCircle className="h-6 w-6 text-brand-600" />
          <h2 className="mt-3 font-semibold">Support centre</h2>
          <p className="mt-1 text-sm text-slate-600">Create a ticket, attach screenshots and follow the conversation with our agents.</p>
          <ButtonLink href="/account/support/new" className="mt-4">Open a ticket</ButtonLink>
        </Card>
        <Card className="space-y-3 p-6 text-sm text-slate-700">
          <p className="flex items-center gap-2"><Mail className="h-4 w-4 text-brand-600" /> support@commercelab.demo</p>
          <p className="flex items-center gap-2"><Phone className="h-4 w-4 text-brand-600" /> +234 700 000 0000 (Mon–Sat, 8am–8pm)</p>
          <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-brand-600" /> 12 Admiralty Way, Lekki Phase 1, Lagos</p>
        </Card>
      </div>
    </div>
  );
}
