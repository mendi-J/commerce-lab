import type { Permission } from "@/lib/auth/rbac";

export type AdminNavItem = { href: string; label: string; icon: string; permission: Permission };

/** Sidebar entries; each is shown only to roles holding the permission. */
export const ADMIN_NAV: { section: string; items: AdminNavItem[] }[] = [
  {
    section: "Overview",
    items: [
      { href: "/admin", label: "Dashboard", icon: "LayoutDashboard", permission: "dashboard.view" },
      { href: "/admin/reports", label: "Reports", icon: "BarChart3", permission: "reports.read" },
    ],
  },
  {
    section: "Commerce",
    items: [
      { href: "/admin/orders", label: "Orders", icon: "Package", permission: "orders.read" },
      { href: "/admin/transactions", label: "Transactions", icon: "CreditCard", permission: "payments.read" },
      { href: "/admin/refunds", label: "Refunds", icon: "RotateCcw", permission: "refunds.read" },
      { href: "/admin/customers", label: "Customers", icon: "Users", permission: "customers.read" },
    ],
  },
  {
    section: "Catalogue",
    items: [
      { href: "/admin/products", label: "Products", icon: "ShoppingBag", permission: "catalog.write" },
      { href: "/admin/categories", label: "Categories", icon: "FolderTree", permission: "catalog.write" },
      { href: "/admin/inventory", label: "Inventory", icon: "Boxes", permission: "inventory.write" },
      { href: "/admin/discounts", label: "Promotions", icon: "BadgePercent", permission: "discounts.write" },
      { href: "/admin/reviews", label: "Reviews", icon: "Star", permission: "reviews.moderate" },
    ],
  },
  {
    section: "Support",
    items: [{ href: "/admin/support", label: "Support desk", icon: "LifeBuoy", permission: "support.read" }],
  },
  {
    section: "System",
    items: [
      { href: "/admin/audit-logs", label: "Audit logs", icon: "ScrollText", permission: "audit.read" },
      { href: "/admin/app-logs", label: "Application logs", icon: "Terminal", permission: "audit.read" },
      { href: "/admin/test-lab", label: "Test Lab", icon: "FlaskConical", permission: "testlab.run" },
      { href: "/admin/settings", label: "Settings", icon: "Settings", permission: "settings.write" },
    ],
  },
];
