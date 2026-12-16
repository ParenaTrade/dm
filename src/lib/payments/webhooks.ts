import { createHmac } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import type Stripe from "stripe";
import { db } from "@/db";
import { orders, type Order } from "@/db/schema";
import { audit } from "@/lib/audit";
import { adminNoticeTemplate } from "@/lib/email-templates";
import { safeEqual } from "@/lib/hash";
import { sendMail } from "@/lib/mailer";
import { fulfillOrder } from "@/lib/payments/orders";

async function notifyAdmin(subject: string, body: string) {
  const to = process.env.ADMIN_NOTIFY_EMAIL;
  if (!to) return;
  await sendMail({ to, ...adminNoticeTemplate(subject, body) }).catch(() => undefined);
}

async function findOrder(where: ReturnType<typeof eq>): Promise<Order | null> {
  const rows = await db.select().from(orders).where(where).limit(1);
  return rows[0] ?? null;
}

/** Tutar/para birimi uyuşmazsa aktivasyon YOK; sipariş incelemeye alınır. */
async function flagMismatch(order: Order, detail: Record<string, unknown>) {
  await db
    .update(orders)
    .set({ status: "awaiting_review", flag: "amount_mismatch", updatedAt: new Date() })
    .where(and(eq(orders.id, order.id), inArray(orders.status, ["pending", "awaiting_payment", "expired", "failed"])));
  await audit({ action: "order.amount_mismatch", entity: "order", entityId: order.id, meta: detail });
  await notifyAdmin("Ödeme tutarı uyuşmuyor", `Sipariş ${order.orderNo}: sağlayıcıdan gelen tutar sipariş ile eşleşmedi. Elle incele.`);
}

/* ------------------------------ Stripe ------------------------------ */

export async function handleStripeEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.payment_status !== "paid") return; // ödeme henüz tamamlanmadı (async yöntemler)
      const orderId = session.metadata?.order_id;
      if (!orderId) return;
      const order = await findOrder(eq(orders.id, orderId));
      if (!order) return;
      const paid = session.amount_total === order.amountCents && String(session.currency).toUpperCase() === order.currency.toUpperCase();
      if (!paid) {
        await flagMismatch(order, { amount_total: session.amount_total, currency: session.currency });
        return;
      }
      const ref = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
      await fulfillOrder(order.id, "webhook", { providerPaymentRef: ref ?? session.id });
      return;
    }
    case "checkout.session.async_payment_failed":
    case "checkout.session.expired": {
      const session = event.data.object as Stripe.Checkout.Session;
      const orderId = session.metadata?.order_id;
      if (!orderId) return;
      const next = event.type === "checkout.session.expired" ? "expired" : "failed";
      await db
        .update(orders)
        .set({ status: next, updatedAt: new Date() })
        .where(and(eq(orders.id, orderId), inArray(orders.status, ["pending", "awaiting_payment"])));
      return;
    }
    case "charge.refunded": {
      const charge = event.data.object as Stripe.Charge;
      const pi = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
      if (!pi) return;
      const order = await findOrder(eq(orders.providerPaymentRef, pi));
      if (!order) return;
      // Otomatik lisans kaldırma YOK: siparişi işaretle, yöneticiye bildir.
      await db
        .update(orders)
        .set({ status: charge.refunded ? "refunded" : order.status, flag: charge.refunded ? "refunded" : "partial_refund", updatedAt: new Date() })
        .where(and(eq(orders.id, order.id), inArray(orders.status, ["paid", "refunded"])));
      await audit({ action: "order.refunded", entity: "order", entityId: order.id, meta: { charge: charge.id, full: charge.refunded } });
      await notifyAdmin("Stripe iadesi", `Sipariş ${order.orderNo} için iade yapıldı. Lisansı elle gözden geçir.`);
      return;
    }
    case "charge.dispute.created": {
      const dispute = event.data.object as Stripe.Dispute;
      const pi = typeof dispute.payment_intent === "string" ? dispute.payment_intent : dispute.payment_intent?.id;
      if (!pi) return;
      const order = await findOrder(eq(orders.providerPaymentRef, pi));
      if (!order) return;
      await db.update(orders).set({ flag: "dispute", updatedAt: new Date() }).where(eq(orders.id, order.id));
      await audit({ action: "order.dispute", entity: "order", entityId: order.id, meta: { dispute: dispute.id, reason: dispute.reason } });
      await notifyAdmin("Stripe itirazı (dispute)", `Sipariş ${order.orderNo} için itiraz açıldı. Stripe panelinden yanıtla.`);
      return;
    }
    default:
      return;
  }
}

/* ------------------------------ PayTR ------------------------------- */

export async function handlePaytrNotification(f: { merchant_oid: string; status: string; total_amount: string }): Promise<void> {
  const order = await findOrder(eq(orders.orderNo, f.merchant_oid));
  if (!order) return;
  if (f.status === "success") {
    if (String(order.amountCents) !== String(f.total_amount)) {
      await flagMismatch(order, { total_amount: f.total_amount });
      return;
    }
    await fulfillOrder(order.id, "webhook", { providerPaymentRef: `paytr-${order.orderNo}` });
  } else {
    await db
      .update(orders)
      .set({ status: "failed", updatedAt: new Date() })
      .where(and(eq(orders.id, order.id), inArray(orders.status, ["pending", "awaiting_payment"])));
  }
}

/* --------------------------- NOWPayments ---------------------------- */

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sortKeys(v)]));
  }
  return value;
}

/** IPN imzası: anahtarları sıralı JSON'un HMAC-SHA512'si (x-nowpayments-sig). Resmî dokümanla doğrula. */
export function nowpaymentsSignature(body: Record<string, unknown>, secret: string): string {
  return createHmac("sha512", secret).update(JSON.stringify(sortKeys(body))).digest("hex");
}

export function verifyNowpayments(body: Record<string, unknown>, header: string | null): boolean {
  const secret = process.env.NOWPAYMENTS_IPN_SECRET;
  if (!secret || !header) return false;
  return safeEqual(nowpaymentsSignature(body, secret), header);
}

export async function handleNowpayments(body: Record<string, unknown>): Promise<void> {
  const order = await findOrder(eq(orders.orderNo, String(body.order_id ?? "")));
  if (!order) return;
  const status = String(body.payment_status ?? "");
  if (status === "finished") {
    const amountOk = Math.round(Number(body.price_amount) * 100) === order.amountCents;
    const currencyOk = String(body.price_currency ?? "").toUpperCase() === order.currency.toUpperCase();
    if (!amountOk || !currencyOk) {
      await flagMismatch(order, { price_amount: body.price_amount, price_currency: body.price_currency });
      return;
    }
    await fulfillOrder(order.id, "webhook", { providerPaymentRef: `np-${String(body.payment_id ?? order.orderNo)}` });
  } else if (status === "partially_paid") {
    await db
      .update(orders)
      .set({ status: "awaiting_review", flag: "partially_paid", updatedAt: new Date() })
      .where(and(eq(orders.id, order.id), inArray(orders.status, ["pending", "awaiting_payment"])));
  } else if (status === "failed" || status === "expired") {
    await db
      .update(orders)
      .set({ status: "failed", updatedAt: new Date() })
      .where(and(eq(orders.id, order.id), inArray(orders.status, ["pending", "awaiting_payment"])));
  }
}
