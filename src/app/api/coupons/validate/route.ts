import { getPlan } from "@/lib/account";
import { getCurrentUser } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { OrderError, priceForProvider, validateCoupon } from "@/lib/payments/orders";
import type { ProviderId } from "@/lib/env";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Kupon önizleme: indirim SUNUCUDA hesaplanır (istemci kodları sabit kodlamaz). */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Giriş gerekli", 401);
  const body = (await request.json().catch(() => ({}))) as { planSlug?: string; code?: string; provider?: string };
  const plan = await getPlan(String(body.planSlug ?? ""));
  if (!plan) return jsonError("Plan bulunamadı", 404);
  const price = await priceForProvider(plan, (body.provider as ProviderId) ?? "bank");
  if (!price) return jsonError("Bu yöntemde fiyat tanımlı değil.");
  try {
    const applied = await validateCoupon(body.code, plan.slug, user.id, price.amountCents);
    if (!applied) return jsonError("Kupon kodu gir.");
    return Response.json({
      ok: true,
      code: applied.coupon.code,
      percentOff: applied.coupon.percentOff,
      discountCents: applied.discountCents,
      amountCents: Math.max(0, price.amountCents - applied.discountCents),
      currency: price.currency,
    });
  } catch (error) {
    if (error instanceof OrderError) return jsonError(error.message, error.status);
    throw error;
  }
}
