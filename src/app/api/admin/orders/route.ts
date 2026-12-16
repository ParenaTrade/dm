import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { getAdminUser } from "@/lib/auth";
import { clientIp, jsonError } from "@/lib/http";
import { approveManualOrder, rejectManualOrder } from "@/lib/payments/manual";
import { OrderError } from "@/lib/payments/orders";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Havale/kripto siparişi: onayla ya da reddet. Onay idempotenttir (çift tıklama tek abonelik açar). */
export async function POST(request: Request) {
  const admin = await getAdminUser();
  if (!admin) return jsonError("Yetkisiz", 403);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const rows = await db.select().from(orders).where(eq(orders.id, String(body.orderId ?? ""))).limit(1);
  const order = rows[0];
  if (!order) return jsonError("Sipariş bulunamadı", 404);
  const note = String(body.note ?? "").slice(0, 500);

  try {
    if (body.action === "approve") {
      const received = Number(body.receivedCents);
      if (!Number.isInteger(received) || received < 0) return jsonError("Gelen tutarı gir (kuruş/cent cinsinden tam sayı).");
      const result = await approveManualOrder({
        order,
        adminId: admin.id,
        receivedCents: received,
        confirmMismatch: body.confirmMismatch === true,
        note,
        ip: clientIp(request),
      });
      return Response.json({ ok: true, alreadyDone: !result.done });
    }
    if (body.action === "reject") {
      await rejectManualOrder({ order, adminId: admin.id, note, ip: clientIp(request) });
      return Response.json({ ok: true });
    }
    return jsonError("Bilinmeyen işlem");
  } catch (error) {
    if (error instanceof OrderError) return jsonError(error.message, error.status, error.status === 409 ? { needConfirm: true } : undefined);
    throw error;
  }
}
