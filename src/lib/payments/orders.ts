import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  couponRedemptions,
  coupons,
  games,
  orders,
  payments,
  planPrices,
  plans,
  referralRewards,
  subscriptions,
  users,
  type Coupon,
  type Order,
  type Plan,
  type User,
} from "@/db/schema";
import {
  extendActiveSubscription,
  getActiveSubscription,
  grantLibrary,
  planDurationDays,
  type Tx,
} from "@/lib/account";
import { audit } from "@/lib/audit";
import { paymentReceivedTemplate } from "@/lib/email-templates";
import { providerCurrencies, type ProviderId } from "@/lib/env";
import { randomAlnum } from "@/lib/hash";
import { sendMail } from "@/lib/mailer";
import { isUniqueViolation } from "@/lib/pg-errors";
import { CARD_TTL_MS, MANUAL_TTL_MS } from "@/lib/payments/types";

const DAY = 86_400_000;

export class OrderError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

/* ------------------------------------------------------------------ */
/* Fiyat                                                               */
/* ------------------------------------------------------------------ */

/** plan_prices'tan fiyat. null = bu para biriminde fiyat belirlenmemiş (satın alınamaz). */
export async function getPlanPrice(planId: string, currency: string): Promise<number | null> {
  const rows = await db
    .select({ amount: planPrices.amountCents })
    .from(planPrices)
    .where(and(eq(planPrices.planId, planId), eq(planPrices.currency, currency)))
    .limit(1);
  return rows[0]?.amount ?? null;
}

export async function getPlanPrices(planId: string): Promise<Record<string, number | null>> {
  const rows = await db.select().from(planPrices).where(eq(planPrices.planId, planId));
  return Object.fromEntries(rows.map((r) => [r.currency, r.amountCents]));
}

/** Sağlayıcı için kullanılacak para birimi ve fiyat (ilk fiyatı olan para birimi). */
export async function priceForProvider(plan: Plan, provider: ProviderId): Promise<{ currency: string; amountCents: number } | null> {
  for (const currency of providerCurrencies(provider)) {
    const amount = await getPlanPrice(plan.id, currency);
    if (amount !== null) return { currency, amountCents: amount };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Kupon                                                               */
/* ------------------------------------------------------------------ */

export async function validateCoupon(
  code: string | null | undefined,
  planSlug: string,
  userId: string,
  subtotalCents: number,
): Promise<{ coupon: Coupon; discountCents: number } | null> {
  const clean = (code ?? "").trim().toUpperCase();
  if (!clean) return null;
  const rows = await db.select().from(coupons).where(eq(coupons.code, clean)).limit(1);
  const coupon = rows[0];
  if (!coupon || !coupon.active) throw new OrderError("Kupon kodu geçersiz.");
  if (coupon.expiresAt && coupon.expiresAt.getTime() < Date.now()) throw new OrderError("Kuponun süresi dolmuş.");
  if (coupon.maxRedemptions !== null && coupon.redeemedCount >= coupon.maxRedemptions) {
    throw new OrderError("Bu kuponun kullanım limiti dolmuş.");
  }
  if (coupon.planSlugs && coupon.planSlugs.length > 0 && !coupon.planSlugs.includes(planSlug)) {
    throw new OrderError("Bu kupon seçtiğin plan için geçerli değil.");
  }
  const used = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(couponRedemptions)
    .where(and(eq(couponRedemptions.userId, userId), eq(couponRedemptions.couponCode, clean)));
  if ((used[0]?.n ?? 0) >= coupon.perUserLimit) throw new OrderError("Bu kuponu daha önce kullandın.");

  const discountCents = Math.min(subtotalCents, Math.round((subtotalCents * coupon.percentOff) / 100));
  return { coupon, discountCents };
}

/* ------------------------------------------------------------------ */
/* Sipariş oluşturma                                                   */
/* ------------------------------------------------------------------ */

export async function createOrder(input: {
  user: User;
  plan: Plan;
  provider: ProviderId;
  gameId?: string | null;
  couponCode?: string | null;
}): Promise<Order> {
  const { user, plan, provider } = input;
  if (!plan.active) throw new OrderError("Bu plan şu an satın alınamıyor.");
  if (plan.slug === "deneme") throw new OrderError("Deneme ödeme gerektirmez; Hesabım'dan başlat.");

  const price = await priceForProvider(plan, provider);
  if (!price || price.amountCents <= 0) {
    throw new OrderError("Bu plan için seçtiğin ödeme yönteminde fiyat tanımlı değil.");
  }

  let gameId: string | null = null;
  if (plan.kind === "single") {
    if (!input.gameId) throw new OrderError("Tek Oyun planı için bir oyun seçmelisin.");
    const rows = await db.select().from(games).where(eq(games.id, input.gameId)).limit(1);
    const game = rows[0];
    if (!game || !game.isPublished) throw new OrderError("Seçilen oyun bulunamadı.", 404);
    if (game.isFree) throw new OrderError("Ücretsiz oyunlar için ödeme gerekmez; kütüphanene ekleyebilirsin.");
    gameId = game.id;
  }

  const applied = await validateCoupon(input.couponCode, plan.slug, user.id, price.amountCents);
  const discountCents = applied?.discountCents ?? 0;
  const amountCents = Math.max(0, price.amountCents - discountCents);
  const manual = provider === "bank" || provider === "crypto";
  const expiresAt = new Date(Date.now() + (manual ? MANUAL_TTL_MS : CARD_TTL_MS));

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const inserted = await db
        .insert(orders)
        .values({
          orderNo: `TMX${randomAlnum(11)}`,
          userId: user.id,
          planId: plan.id,
          planSlug: plan.slug,
          gameId,
          provider: amountCents === 0 ? "free" : provider,
          currency: price.currency,
          subtotalCents: price.amountCents,
          discountCents,
          amountCents,
          couponCode: applied?.coupon.code ?? null,
          status: "pending",
          expiresAt,
        })
        .returning();
      return inserted[0];
    } catch (error) {
      if (isUniqueViolation(error, "order_no")) continue;
      throw error;
    }
  }
  throw new OrderError("Sipariş oluşturulamadı, tekrar dene.", 500);
}

/** Okunurken süresi geçen (ve ödeme bekleyen) siparişleri 'expired' sayar. */
export function effectiveStatus(order: Pick<Order, "status" | "expiresAt">): string {
  if ((order.status === "pending" || order.status === "awaiting_payment") && order.expiresAt.getTime() < Date.now()) {
    return "expired";
  }
  return order.status;
}

export async function getOrderForUser(orderNo: string, userId: string): Promise<Order | null> {
  const rows = await db
    .select()
    .from(orders)
    .where(and(eq(orders.orderNo, orderNo), eq(orders.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function setOrderStatus(orderId: string, status: string, patch: Partial<Order> = {}) {
  await db.update(orders).set({ ...patch, status, updatedAt: new Date() }).where(eq(orders.id, orderId));
}

/* ------------------------------------------------------------------ */
/* Aktivasyon — TEK NOKTA, idempotent                                  */
/* ------------------------------------------------------------------ */

export type FulfillVia = "webhook" | "admin" | "free";

const FROM_STATUSES: Record<FulfillVia, string[]> = {
  // İmzalı sağlayıcı bildirimi: para alınmıştır, süresi geçmiş/başarısız görünen siparişi de açar
  webhook: ["pending", "awaiting_payment", "awaiting_review", "expired", "failed"],
  admin: ["awaiting_payment", "awaiting_review"],
  free: ["pending", "awaiting_payment"],
};

export type FulfillResult =
  | { done: true; order: Order }
  | { done: false; alreadyDone: boolean; order: Order | null };

export async function fulfillOrder(orderId: string, via: FulfillVia, opts?: { providerPaymentRef?: string }): Promise<FulfillResult> {
  const result = await db.transaction(async (tx) => {
    // 1) Atomik durum geçişi: yalnızca bir istek kazanır
    const claimed = await tx
      .update(orders)
      .set({
        status: "paid",
        paidAt: new Date(),
        updatedAt: new Date(),
        ...(opts?.providerPaymentRef ? { providerPaymentRef: opts.providerPaymentRef } : {}),
      })
      .where(and(eq(orders.id, orderId), inArray(orders.status, FROM_STATUSES[via])))
      .returning();
    const order = claimed[0];
    if (!order) {
      const current = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      return { done: false as const, alreadyDone: current[0]?.status === "paid", order: current[0] ?? null };
    }

    const planRows = await tx.select().from(plans).where(eq(plans.slug, order.planSlug)).limit(1);
    const plan = planRows[0];
    if (!plan) throw new Error(`Plan bulunamadı: ${order.planSlug}`);

    const days = planDurationDays(plan);
    const now = new Date();

    // 2) Abonelik: aynı plan → uzat, farklı plan → yeni satır. Mevcut aktif abonelik İPTAL EDİLMEZ.
    let subscriptionId: string;
    let subEndsAt: Date;
    const sameRows =
      plan.kind === "single"
        ? []
        : await tx
            .select()
            .from(subscriptions)
            .where(and(eq(subscriptions.userId, order.userId), eq(subscriptions.planSlug, plan.slug), eq(subscriptions.status, "active")));
    const same = sameRows.find((s) => s.endsAt.getTime() > now.getTime());

    if (same) {
      subEndsAt = new Date(same.endsAt.getTime() + days * DAY);
      await tx
        .update(subscriptions)
        .set({ endsAt: subEndsAt, cancelAtPeriodEnd: false, priceCents: order.amountCents, currency: order.currency })
        .where(eq(subscriptions.id, same.id));
      subscriptionId = same.id;
    } else {
      subEndsAt = new Date(now.getTime() + days * DAY);
      const inserted = await tx
        .insert(subscriptions)
        .values({
          userId: order.userId,
          planId: plan.id,
          planSlug: plan.slug,
          planName: plan.name,
          status: "active",
          priceCents: order.amountCents,
          currency: order.currency,
          autoRenew: false,
          startsAt: now,
          endsAt: subEndsAt,
        })
        .returning({ id: subscriptions.id });
      subscriptionId = inserted[0].id;
    }

    // 3) Ödeme defteri (sipariş başına tek satır)
    await tx
      .insert(payments)
      .values({
        userId: order.userId,
        subscriptionId,
        amountCents: order.amountCents,
        currency: order.currency,
        provider: order.provider,
        status: order.amountCents === 0 ? "free" : "paid",
        reference: order.providerPaymentRef ?? opts?.providerPaymentRef ?? order.orderNo,
        couponCode: order.couponCode,
        orderId: order.id,
      })
      .onConflictDoNothing();

    // 4) Lisanslar
    await grantLibrary(tx, { userId: order.userId, plan, endsAt: subEndsAt, gameId: order.gameId, durationDays: days });

    // 5) Kupon kullanımı
    if (order.couponCode) {
      const redeemed = await tx
        .insert(couponRedemptions)
        .values({ orderId: order.id, couponCode: order.couponCode, userId: order.userId })
        .onConflictDoNothing()
        .returning({ id: couponRedemptions.id });
      if (redeemed[0]) {
        await tx
          .update(coupons)
          .set({ redeemedCount: sql`${coupons.redeemedCount} + 1` })
          .where(eq(coupons.code, order.couponCode));
      }
    }

    // 6) Davet ödülü
    if (order.amountCents > 0) await grantReferralReward(tx, order);

    return { done: true as const, order };
  });

  if (result.done) {
    void notifyPaid(result.order);
    await audit({ action: "order.paid", entity: "order", entityId: result.order.id, meta: { via, orderNo: result.order.orderNo } });
  }
  return result;
}

/** Davet edilenin İLK gerçek ücretli siparişinde iki tarafa +7 gün (tek sefer). */
async function grantReferralReward(tx: Tx, order: Order) {
  const userRows = await tx.select().from(users).where(eq(users.id, order.userId)).limit(1);
  const invitee = userRows[0];
  if (!invitee?.referredBy) return;

  const inviterRows = await tx.select().from(users).where(eq(users.referralCode, invitee.referredBy)).limit(1);
  const inviter = inviterRows[0];
  if (!inviter || inviter.id === invitee.id) return;
  if (inviter.emailCanonical && inviter.emailCanonical === invitee.emailCanonical) return;

  // "İlk" ücretli sipariş: bu sipariş dışında ödenmiş ücretli sipariş olmamalı
  const previous = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(orders)
    .where(and(eq(orders.userId, invitee.id), eq(orders.status, "paid"), sql`${orders.amountCents} > 0`, sql`${orders.id} <> ${order.id}`));
  if ((previous[0]?.n ?? 0) > 0) return;

  const reward = await tx
    .insert(referralRewards)
    .values({ inviteeId: invitee.id, inviterId: inviter.id, days: 7 })
    .onConflictDoNothing()
    .returning({ id: referralRewards.id });
  if (!reward[0]) return;

  await extendActiveSubscription(tx, invitee.id, 7);
  await extendActiveSubscription(tx, inviter.id, 7);
}

async function notifyPaid(order: Order) {
  try {
    const rows = await db.select().from(users).where(eq(users.id, order.userId)).limit(1);
    const user = rows[0];
    if (!user) return;
    const planRows = await db.select().from(plans).where(eq(plans.slug, order.planSlug)).limit(1);
    const base = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ?? "";
    const mail = paymentReceivedTemplate(
      user.name,
      planRows[0]?.name ?? order.planSlug,
      order.amountCents,
      order.currency,
      order.orderNo,
      `${base}/hesap/abonelik`,
    );
    await sendMail({ to: user.email, ...mail });
  } catch (error) {
    console.error("ödeme e-postası gönderilemedi:", error);
  }
}

/** Ücretsiz (%100 kuponlu) sipariş: ödeme sağlayıcısı atlanır. */
export async function fulfillFreeOrder(order: Order) {
  return fulfillOrder(order.id, "free");
}

export async function getActiveSubscriptionFor(userId: string) {
  return getActiveSubscription(userId);
}
