import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth/guards";
import { adminListCategories } from "@/server/admin/catalog";
import { PageHeader } from "@/components/ui/misc";
import { CategoryManager } from "@/components/admin/category-manager";

export const metadata: Metadata = { title: "Categories" };

export default async function CategoriesPage() {
  await requireStaff("catalog.write", "/admin/categories");
  const categories = await adminListCategories();
  return (
    <>
      <PageHeader title="Categories" description="Group products for browsing. Inactive categories are hidden from the store." />
      <CategoryManager categories={categories} />
    </>
  );
}
