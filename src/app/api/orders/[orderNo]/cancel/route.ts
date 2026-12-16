import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { getOrderForUser } from "@/lib/payments/orders";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(_request: Request, ctx: { params: Promise<{ orderNo: string }> }) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Giriş gerekli", 401);
  const { orderNo } = await ctx.params;
  const order = await getOrderForUser(orderNo, user.id);
  if (!order) return jsonError("Sipariş bulunamadı", 404);
  const updated = await db
    .update(orders)
    .set({ status: "canceled", updatedAt: new Date() })
    .where(and(eq(orders.id, order.id), inArray(orders.status, ["pending", "awaiting_payment"])))
    .returning({ id: orders.id });
  if (!updated[0]) return jsonError("Bu sipariş iptal edilemez.", 409);
  return Response.json({ ok: true });
}
