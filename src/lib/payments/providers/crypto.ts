import { eq } from "drizzle-orm";
import { db } from "@/db";
import { cryptoWallets, orders } from "@/db/schema";
import { cryptoMode, isProviderConfigured } from "@/lib/env";
import type { PaymentProvider } from "@/lib/payments/types";

export const cryptoProvider: PaymentProvider = {
  id: "crypto",
  isEnabled: () => isProviderConfigured("crypto"),
  async createPayment(order, user, ctx) {
    if (cryptoMode() === "nowpayments") {
      // NOWPayments fatura (invoice) API'si — resmî dokümana göre doğrulanmalı (bkz. README)
      const res = await fetch("https://api.nowpayments.io/v1/invoice", {
        method: "POST",
        headers: { "x-api-key": process.env.NOWPAYMENTS_API_KEY ?? "", "Content-Type": "application/json" },
        body: JSON.stringify({
          price_amount: order.amountCents / 100,
          price_currency: order.currency.toLowerCase(),
          order_id: order.orderNo,
          order_description: `TikBox ${order.planSlug}`,
          ipn_callback_url: `${ctx.baseUrl}/api/webhooks/nowpayments`,
          success_url: `${ctx.baseUrl}/odeme/siparis/${order.orderNo}`,
          cancel_url: `${ctx.baseUrl}/odeme/siparis/${order.orderNo}`,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { id?: string | number; invoice_url?: string };
      if (!res.ok || !data.invoice_url) throw new Error("Kripto ödeme faturası oluşturulamadı");
      await db
        .update(orders)
        .set({ status: "awaiting_payment", providerRef: String(data.id ?? ""), updatedAt: new Date() })
        .where(eq(orders.id, order.id));
      return { kind: "redirect", url: data.invoice_url };
    }

    const wallets = await db.select({ id: cryptoWallets.id }).from(cryptoWallets).where(eq(cryptoWallets.active, true)).limit(1);
    if (!wallets[0]) throw new Error("Kripto ödeme için tanımlı cüzdan yok");
    await db.update(orders).set({ status: "awaiting_payment", updatedAt: new Date() }).where(eq(orders.id, order.id));
    void user;
    return { kind: "instructions", url: `/odeme/siparis/${order.orderNo}` };
  },
};
