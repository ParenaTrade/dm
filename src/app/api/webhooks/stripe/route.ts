import { stripeClient } from "@/lib/payments/providers/stripe";
import { processOnce } from "@/lib/payments/events";
import { handleStripeEvent } from "@/lib/payments/webhooks";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Yalnızca imza doğrulamasıyla çalışır (çerez/CSRF yok). HAM gövde gerekir. */
export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return new Response("Stripe yapılandırılmamış", { status: 503 });

  const signature = request.headers.get("stripe-signature");
  if (!signature) return new Response("İmza yok", { status: 400 });

  const raw = await request.text();
  let event;
  try {
    event = stripeClient().webhooks.constructEvent(raw, signature, secret);
  } catch {
    return new Response("Geçersiz imza", { status: 400 });
  }

  try {
    const outcome = await processOnce("stripe", event.id, { type: event.type }, () => handleStripeEvent(event));
    return Response.json({ received: true, duplicate: outcome.duplicate });
  } catch (error) {
    console.error("stripe webhook hatası:", error);
    return new Response("İşlenemedi", { status: 500 }); // Stripe tekrar dener
  }
}
