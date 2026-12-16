import { getCurrentUser } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { effectiveStatus, getOrderForUser } from "@/lib/payments/orders";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Durum sorgusu (5 sn aralıklı). Başka kullanıcının siparişi 404 döner. */
export async function GET(_request: Request, ctx: { params: Promise<{ orderNo: string }> }) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Giriş gerekli", 401);
  const { orderNo } = await ctx.params;
  const order = await getOrderForUser(orderNo, user.id);
  if (!order) return jsonError("Sipariş bulunamadı", 404);
  return Response.json({
    ok: true,
    order: {
      orderNo: order.orderNo,
      status: effectiveStatus(order),
      provider: order.provider,
      amountCents: order.amountCents,
      currency: order.currency,
      paidAt: order.paidAt,
      expiresAt: order.expiresAt,
    },
  });
}
