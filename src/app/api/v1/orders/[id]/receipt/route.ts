import { route } from "@/lib/api";
import { isStaff } from "@/lib/auth/rbac";
import { getOrder } from "@/server/orders";
import { renderReceipt } from "@/server/receipts";

export const GET = route<{ id: string }>({ auth: "required" }, async (ctx) => {
  const order = await getOrder(ctx.params.id, isStaff(ctx.user.role) ? {} : { userId: ctx.user.id });
  const pdf = await renderReceipt(order);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="receipt-${order.reference}.pdf"`,
      "cache-control": "private, no-store",
    },
  });
});
