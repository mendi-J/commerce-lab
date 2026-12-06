import { route } from "@/lib/api";
import { getProductBySlug, recordProductView } from "@/server/catalog";
import { reviewEligibility } from "@/server/reviews";

export const GET = route<{ slug: string }>({ auth: "optional", sim: "productDetail" }, async (ctx) => {
  const product = await getProductBySlug(ctx.params.slug);
  recordProductView(product.id);
  return { ...product, reviewEligibility: await reviewEligibility(ctx.user?.id ?? null, product.id) };
});
