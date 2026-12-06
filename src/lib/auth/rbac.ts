import type { RoleName } from "@prisma/client";

export const PERMISSIONS = [
  "dashboard.view",
  "customers.read",
  "customers.write",
  "catalog.write",
  "inventory.write",
  "orders.read",
  "orders.write",
  "payments.read",
  "payments.write",
  "refunds.read",
  "refunds.write",
  "discounts.write",
  "reviews.moderate",
  "support.read",
  "support.write",
  "support.assign",
  "reports.read",
  "audit.read",
  "settings.write",
  "testlab.run",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<RoleName, readonly Permission[]> = {
  ADMIN: PERMISSIONS,
  SUPPORT: [
    "support.read",
    "support.write",
    "support.assign",
    "customers.read",
    "orders.read",
    "payments.read",
    "refunds.read",
  ],
  CUSTOMER: [],
};

export function can(role: RoleName | undefined | null, permission: Permission) {
  if (!role) return false;
  return ROLE_PERMISSIONS[role].includes(permission);
}

export const isStaff = (role: RoleName | undefined | null) => role === "ADMIN" || role === "SUPPORT";
