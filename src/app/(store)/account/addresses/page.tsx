import type { Metadata } from "next";
import { requireCustomer } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { listAddresses } from "@/server/account";
import { PageHeader } from "@/components/ui/misc";
import { AddressesManager, type SavedAddress } from "@/components/account/addresses-manager";

export const metadata: Metadata = { title: "Addresses · CommerceLab" };

export default async function AddressesPage() {
  const user = await requireCustomer("/account/addresses");
  const [addresses, me] = await Promise.all([listAddresses(user.id), prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { phone: true } })]);
  const items: SavedAddress[] = addresses.map((a) => ({
    id: a.id,
    recipientName: a.recipientName,
    phone: a.phone,
    street: a.street,
    city: a.city,
    state: a.state,
    country: a.country,
    postalCode: a.postalCode,
    addressType: a.addressType,
    isDefault: a.isDefault,
  }));
  return (
    <div>
      <PageHeader title="Delivery addresses" description="Save up to 10 addresses. Your default is pre-selected at checkout." />
      <AddressesManager addresses={items} defaults={{ recipientName: `${user.firstName} ${user.lastName}`, phone: me.phone ?? "" }} />
    </div>
  );
}
