import { randomUUID } from "node:crypto";
import { getCurrentUser } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { enforce } from "@/lib/rate-limit";
import { submitNotice } from "@/lib/payments/manual";
import { getOrderForUser, OrderError } from "@/lib/payments/orders";
import { uploadReceipt, receiptsConfigured } from "@/lib/receipts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "application/pdf": "pdf" };

/** Havale/kripto "Ödemeyi yaptım" bildirimi (multipart: alanlar + isteğe bağlı dekont). */
export async function POST(request: Request, ctx: { params: Promise<{ orderNo: string }> }) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Giriş gerekli", 401);
  const limited = await enforce(request, "notice", user.id);
  if (limited) return limited;

  const { orderNo } = await ctx.params;
  const order = await getOrderForUser(orderNo, user.id);
  if (!order) return jsonError("Sipariş bulunamadı", 404);

  const form = await request.formData().catch(() => null);
  if (!form) return jsonError("Geçersiz istek");

  let receiptPath: string | undefined;
  const file = form.get("receipt");
  if (file instanceof File && file.size > 0) {
    // MIME ve boyut SUNUCUDA doğrulanır
    const ext = TYPES[file.type];
    if (!ext) return jsonError("Dekont yalnızca png, jpg veya pdf olabilir.");
    if (file.size > MAX_BYTES) return jsonError("Dekont en fazla 5 MB olabilir.");
    if (!receiptsConfigured()) return jsonError("Dekont yükleme şu an yapılandırılmamış; dekontsuz bildirebilirsin.", 503);
    const bytes = new Uint8Array(await file.arrayBuffer());
    receiptPath = `${order.orderNo}/${randomUUID()}.${ext}`;
    const up = await uploadReceipt(receiptPath, bytes, file.type);
    if (!up.ok) return jsonError("Dekont yüklenemedi, tekrar dene.", 502);
  }

  try {
    const amount = Number(form.get("amount"));
    await submitNotice(order, {
      senderName: String(form.get("senderName") ?? "").slice(0, 120),
      amount: Number.isFinite(amount) ? amount : undefined,
      paidAt: String(form.get("paidAt") ?? "").slice(0, 40),
      txid: String(form.get("txid") ?? ""),
      network: String(form.get("network") ?? "").slice(0, 20),
      receiptPath,
    });
  } catch (error) {
    if (error instanceof OrderError) return jsonError(error.message, error.status);
    throw error;
  }
  return Response.json({ ok: true });
}
