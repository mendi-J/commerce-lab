import { route } from "@/lib/api";
import { listProducts } from "@/server/catalog";

export const GET = route({ sim: "search" }, async (ctx) => {
  const brand = ctx.req.nextUrl.searchParams.getAll("brand");
  return listProducts({ ...ctx.query, brand: brand.length > 1 ? brand : ctx.query.brand });
});
