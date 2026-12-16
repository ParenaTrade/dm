import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orders, plans } from "@/db/schema";
import { isProviderConfigured, paytrConfig } from "@/lib/env";
import { safeEqual } from "@/lib/hash";
import type { PaymentProvider } from "@/lib/payments/types";

const hmac64 = (data: string, key: string) => createHmac("sha256", key).update(data).digest("base64");

/** PayTR iFrame API: get-token isteği için imza. Resmî dokümandaki sıra ile birebir. */
export function paytrTokenHash(f: {
  merchantId: string; userIp: string; merchantOid: string; email: string; paymentAmount: string;
  userBasket: string; noInstallment: string; maxInstallment: string; currency: string; testMode: string;
  merchantSalt: string; merchantKey: string;
}): string {
  const raw = f.merchantId + f.userIp + f.merchantOid + f.email + f.paymentAmount + f.userBasket +
    f.noInstallment + f.maxInstallment + f.currency + f.testMode;
  return hmac64(raw + f.merchantSalt, f.merchantKey);
}

/** Bildirim (callback) imzası: merchant_oid + merchant_salt + status + total_amount */
export function paytrCallbackHash(merchantOid: string, status: string, totalAmount: string): string {
  const cfg = paytrConfig();
  return hmac64(merchantOid + cfg.merchantSalt + status + totalAmount, cfg.merchantKey);
}

export function verifyPaytrCallback(f: { merchant_oid: string; status: string; total_amount: string; hash: string }): boolean {
  if (!f.hash) return false;
  return safeEqual(paytrCallbackHash(f.merchant_oid, f.status, f.total_amount), f.hash);
}

export const paytrProvider: PaymentProvider = {
  id: "paytr",
  isEnabled: () => isProviderConfigured("paytr"),
  async createPayment(order, user, ctx) {
    const cfg = paytrConfig();
    const planRows = await db.select({ name: plans.name }).from(plans).where(eq(plans.slug, order.planSlug)).limit(1);
    const planName = planRows[0]?.name ?? order.planSlug;

    const paymentAmount = String(order.amountCents); // kuruş, tam sayı
    const basket = Buffer.from(JSON.stringify([[`TikBox ${planName}`, (order.amountCents / 100).toFixed(2), 1]])).toString("base64");
    const noInstallment = process.env.PAYTR_NO_INSTALLMENT ?? "1";
    const maxInstallment = "0";
    const currency = "TL";

    const fields: Record<string, string> = {
      merchant_id: cfg.merchantId,
      user_ip: ctx.ip,
      merchant_oid: order.orderNo, // yalnızca harf+rakam
      email: user.email,
      payment_amount: paymentAmount,
      user_basket: basket,
      no_installment: noInstallment,
      max_installment: maxInstallment,
      currency,
      test_mode: cfg.testMode,
      user_name: user.name,
      user_address: process.env.PAYTR_DEFAULT_ADDRESS ?? "Dijital hizmet",
      user_phone: process.env.PAYTR_DEFAULT_PHONE ?? "05000000000",
      merchant_ok_url: `${ctx.baseUrl}/odeme/siparis/${order.orderNo}?durum=donus`,
      merchant_fail_url: `${ctx.baseUrl}/odeme/siparis/${order.orderNo}?durum=basarisiz`,
      timeout_limit: "30",
      debug_on: cfg.testMode === "1" ? "1" : "0",
      lang: "tr",
    };
    fields.paytr_token = paytrTokenHash({
      merchantId: cfg.merchantId, userIp: ctx.ip, merchantOid: order.orderNo, email: user.email,
      paymentAmount, userBasket: basket, noInstallment, maxInstallment, currency, testMode: cfg.testMode,
      merchantSalt: cfg.merchantSalt, merchantKey: cfg.merchantKey,
    });

    const res = await fetch("https://www.paytr.com/odeme/api/get-token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
    });
    const data = (await res.json().catch(() => ({}))) as { status?: string; token?: string; reason?: string };
    if (data.status !== "success" || !data.token) {
      throw new Error(`PayTR token alınamadı${data.reason ? `: ${data.reason}` : ""}`);
    }
    await db.update(orders).set({ status: "awaiting_payment", providerRef: data.token, updatedAt: new Date() }).where(eq(orders.id, order.id));
    return { kind: "iframe", url: `/odeme/paytr/${order.orderNo}` };
  },
};
