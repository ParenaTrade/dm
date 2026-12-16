import { getPlan } from "@/lib/account";
import { getCurrentUser } from "@/lib/auth";
import { configuredProviders, simulatedAllowed, type ProviderId } from "@/lib/env";
import { clientIp, jsonError, siteUrl } from "@/lib/http";
import { enforce } from "@/lib/rate-limit";
import { PROVIDERS, listAvailableMethods } from "@/lib/payments";
import { createOrder, fulfillFreeOrder, OrderError, setOrderStatus } from "@/lib/payments/orders";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Sipariş oluşturur ve seçilen yönteme göre ödeme adımını başlatır. Tutar/süre YALNIZCA sunucuda hesaplanır. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Giriş gerekli", 401);
  const limited = await enforce(request, "order", user.id);
  if (limited) return limited;

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const planSlug = String(body.planSlug ?? "");
  const provider = String(body.provider ?? "") as ProviderId;
  if (body.accepted !== true) return jsonError("Sözleşme ve koşulları kabul etmelisin.");

  const plan = await getPlan(planSlug);
  if (!plan) return jsonError("Plan bulunamadı", 404);
  if (!configuredProviders().includes(provider) || (provider === "simulated" && !simulatedAllowed())) {
    return jsonError("Bu ödeme yöntemi şu an kullanılamıyor.", 400);
  }
  const available = await listAvailableMethods(plan);
  if (!available.some((m) => m.provider === provider)) {
    return jsonError("Bu plan için seçtiğin ödeme yöntemi kullanılamıyor.", 400);
  }

  try {
    const order = await createOrder({
      user,
      plan,
      provider,
      gameId: body.gameId ? String(body.gameId) : null,
      couponCode: body.couponCode ? String(body.couponCode) : null,
    });

    // %100 indirimli sipariş: ödeme sağlayıcısı atlanır
    if (order.provider === "free") {
      await fulfillFreeOrder(order);
      return Response.json({ ok: true, orderNo: order.orderNo, next: { kind: "done", url: `/odeme/siparis/${order.orderNo}` } });
    }

    try {
      const next = await PROVIDERS[provider].createPayment(order, user, { ip: clientIp(request), baseUrl: siteUrl(request) });
      if (next.kind === "done") {
        // yalnızca geliştirme "simulated"
        const { fulfillOrder } = await import("@/lib/payments/orders");
        await fulfillOrder(order.id, "free");
        return Response.json({ ok: true, orderNo: order.orderNo, next: { kind: "instructions", url: `/odeme/siparis/${order.orderNo}` } });
      }
      return Response.json({ ok: true, orderNo: order.orderNo, next });
    } catch (error) {
      await setOrderStatus(order.id, "failed");
      console.error("ödeme başlatılamadı:", error);
      return jsonError("Ödeme başlatılamadı. Lütfen başka bir yöntem dene ya da destekle iletişime geç.", 502);
    }
  } catch (error) {
    if (error instanceof OrderError) return jsonError(error.message, error.status);
    throw error;
  }
}
