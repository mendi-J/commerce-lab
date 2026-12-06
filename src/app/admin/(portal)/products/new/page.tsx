import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth/guards";
import { listCategories } from "@/server/catalog";
import { PageHeader } from "@/components/ui/misc";
import { ProductForm } from "@/components/admin/product-form";

export const metadata: Metadata = { title: "New product" };

export default async function NewProductPage() {
  await requireStaff("catalog.write", "/admin/products/new");
  const categories = await listCategories({ includeInactive: true });
  return (
    <>
      <PageHeader breadcrumb={<Link href="/admin/products" className="hover:underline">Products</Link>} title="New product" />
      <ProductForm
        categories={categories.map((c) => ({ id: c.id, name: c.name, isActive: c.isActive }))}
        initial={{ name: "", sku: "", brand: "", categoryId: "", description: "", price: "", discountPrice: "", status: "ACTIVE", isFeatured: false, images: [], specs: [{ key: "", value: "" }], initialStock: "0", lowStockThreshold: "5" }}
      />
    </>
  );
}
