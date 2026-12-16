import { processOnce } from "@/lib/payments/events";
import { handleNowpayments, verifyNowpayments } from "@/lib/payments/webhooks";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return new Response("Geçersiz istek", { status: 400 });
  if (!verifyNowpayments(body, request.headers.get("x-nowpayments-sig"))) {
    return new Response("Geçersiz imza", { status: 400 });
  }
  try {
    await processOnce("nowpayments", `${String(body.payment_id ?? body.order_id)}:${String(body.payment_status)}`, { status: body.payment_status }, () =>
      handleNowpayments(body),
    );
    return Response.json({ received: true });
  } catch (error) {
    console.error("nowpayments hatası:", error);
    return new Response("İşlenemedi", { status: 500 });
  }
}
