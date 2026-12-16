import Stripe from "stripe";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orders, plans } from "@/db/schema";
import { isProviderConfigured } from "@/lib/env";
import type { PaymentProvider } from "@/lib/payments/types";

let client: Stripe | null = null;

/** API sürümü SDK sürümüyle sabittir (package.json'da tam sürüm). */
export function stripeClient(): Stripe {
  if (!client) {
    client = new Stripe(process.env.STRIPE_SECRET_KEY || "sk_test_placeholder", { apiVersion: Stripe.API_VERSION });
  }
  return client;
}

export const stripeProvider: PaymentProvider = {
  id: "stripe",
  isEnabled: () => isProviderConfigured("stripe"),
  async createPayment(order, user, ctx) {
    const planRows = await db.select({ name: plans.name }).from(plans).where(eq(plans.slug, order.planSlug)).limit(1);
    // Stripe, oturum süresini en az 30 dk ister; 31 dk veriyoruz ve siparişi buna eşitliyoruz.
    const expiresAt = Math.floor(Date.now() / 1000) + 31 * 60;
    const session = await stripeClient().checkout.sessions.create({
      mode: "payment",
      client_reference_id: order.orderNo,
      customer_email: user.email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: order.currency.toLowerCase(),
            unit_amount: order.amountCents, // tutar YALNIZCA sipariş kaydından
            product_data: { name: `TikBox — ${planRows[0]?.name ?? order.planSlug}` },
          },
        },
      ],
      metadata: { order_id: order.id, order_no: order.orderNo },
      payment_intent_data: { metadata: { order_id: order.id, order_no: order.orderNo } },
      success_url: `${ctx.baseUrl}/odeme/siparis/${order.orderNo}?durum=donus`,
      cancel_url: `${ctx.baseUrl}/odeme/siparis/${order.orderNo}?durum=iptal`,
      expires_at: expiresAt,
    });
    if (!session.url) throw new Error("Stripe ödeme bağlantısı alınamadı");
    await db
      .update(orders)
      .set({ status: "awaiting_payment", providerRef: session.id, expiresAt: new Date(expiresAt * 1000), updatedAt: new Date() })
      .where(eq(orders.id, order.id));
    return { kind: "redirect", url: session.url };
  },
};
