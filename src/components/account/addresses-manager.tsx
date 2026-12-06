"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MapPin, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { api } from "@/lib/client";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Alert, Badge, Card, EmptyState } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useApiForm } from "@/components/ui/use-api-form";
import { AddressFields, addressPayload, emptyAddress, validateAddress, type AddressInput } from "./address-form";

export type SavedAddress = {
  id: string;
  recipientName: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  country: string;
  postalCode: string | null;
  addressType: "HOME" | "WORK" | "OTHER";
  isDefault: boolean;
};

const MAX = 10;
const localPhone = (p: string) => (p.startsWith("+234") ? `0${p.slice(4)}` : p);
const TYPE_LABEL = { HOME: "Home", WORK: "Work", OTHER: "Other" } as const;

export function AddressesManager({ addresses, defaults }: { addresses: SavedAddress[]; defaults: { recipientName: string; phone: string } }) {
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState<SavedAddress | "new" | null>(null);
  const [deleting, setDeleting] = useState<SavedAddress | null>(null);
  const action = useApiForm();

  const makeDefault = async (a: SavedAddress) => {
    const res = await action.run(() => api(`/api/v1/account/addresses/${a.id}/default`, { method: "POST" }));
    if (res) {
      toast({ tone: "success", title: "Default address updated" });
      router.refresh();
    }
  };
  const remove = async () => {
    if (!deleting) return;
    const res = await action.run(() => api(`/api/v1/account/addresses/${deleting.id}`, { method: "DELETE" }));
    if (res) {
      toast({ tone: "success", title: "Address deleted" });
      setDeleting(null);
      router.refresh();
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          {addresses.length} of {MAX} addresses saved
        </p>
        <Button onClick={() => setEditing("new")} disabled={addresses.length >= MAX} data-testid="address-add">
          <Plus className="h-4 w-4" /> Add address
        </Button>
      </div>
      {action.formError && <Alert tone="error">{action.formError}</Alert>}
      {addresses.length === 0 ? (
        <Card>
          <EmptyState icon={MapPin} title="No saved addresses" description="Add a delivery address to check out faster." action={<Button onClick={() => setEditing("new")}>Add your first address</Button>} />
        </Card>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2" data-testid="address-list">
          {addresses.map((a) => (
            <li key={a.id}>
              <Card className={a.isDefault ? "h-full border-brand-300 ring-1 ring-brand-200" : "h-full"} data-testid="address-card">
                <div className="flex h-full flex-col p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-slate-900">{a.recipientName}</p>
                      <p className="text-sm text-slate-500">{a.phone}</p>
                    </div>
                    <div className="flex gap-1.5">
                      <Badge>{TYPE_LABEL[a.addressType]}</Badge>
                      {a.isDefault && <Badge tone="brand">Default</Badge>}
                    </div>
                  </div>
                  <address className="mt-3 flex-1 text-sm not-italic leading-relaxed text-slate-700">
                    {a.street}
                    <br />
                    {a.city}, {a.state}
                    {a.postalCode ? ` ${a.postalCode}` : ""}
                    <br />
                    {a.country}
                  </address>
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                    <Button variant="ghost" size="sm" onClick={() => setEditing(a)} data-testid="address-edit">
                      <Pencil className="h-4 w-4" /> Edit
                    </Button>
                    {!a.isDefault && (
                      <Button variant="ghost" size="sm" onClick={() => makeDefault(a)} disabled={action.submitting} data-testid="address-make-default">
                        <Star className="h-4 w-4" /> Set as default
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" className="text-red-600 hover:bg-red-50" onClick={() => setDeleting(a)} data-testid="address-delete">
                      <Trash2 className="h-4 w-4" /> Delete
                    </Button>
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <AddressDialog
          address={editing === "new" ? null : editing}
          defaults={defaults}
          first={addresses.length === 0}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={remove}
        loading={action.submitting}
        tone="danger"
        title="Delete this address?"
        confirmLabel="Delete address"
        description={deleting ? `${deleting.street}, ${deleting.city}. ${deleting.isDefault ? "Another saved address will become your default." : ""}` : undefined}
      />
    </div>
  );
}

function AddressDialog({ address, defaults, first, onClose, onSaved }: { address: SavedAddress | null; defaults: { recipientName: string; phone: string }; first: boolean; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const { errors, setErrors, formError, submitting, run } = useApiForm();
  const [value, setValue] = useState<AddressInput>(
    address
      ? { recipientName: address.recipientName, phone: localPhone(address.phone), street: address.street, city: address.city, state: address.state, postalCode: address.postalCode ?? "", addressType: address.addressType, isDefault: address.isDefault }
      : emptyAddress({ recipientName: defaults.recipientName, phone: localPhone(defaults.phone), isDefault: first }),
  );
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local = validateAddress(value);
    if (Object.keys(local).length) return setErrors(local);
    const res = await run(() =>
      address ? api(`/api/v1/account/addresses/${address.id}`, { method: "PUT", body: addressPayload(value) }) : api("/api/v1/account/addresses", { body: addressPayload(value) }),
    );
    if (res) {
      toast({ tone: "success", title: address ? "Address updated" : "Address added" });
      onSaved();
    }
  };
  return (
    <Dialog open onClose={onClose} size="lg" title={address ? "Edit address" : "Add a delivery address"}>
      <form onSubmit={submit} noValidate className="space-y-4" data-testid="address-form">
        {formError && <Alert tone="error">{formError}</Alert>}
        <AddressFields value={value} onChange={(v) => { setValue(v); setErrors({}); }} errors={errors} showDefault={!address?.isDefault} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting} data-testid="address-save">
            {address ? "Save changes" : "Save address"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
