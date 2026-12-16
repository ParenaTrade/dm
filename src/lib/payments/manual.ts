import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { orders, users, type Order, type User } from "@/db/schema";
import { audit } from "@/lib/audit";
import { paymentRejectedTemplate } from "@/lib/email-templates";
import { sendMail } from "@/lib/mailer";
import { isUniqueViolation } from "@/lib/pg-errors";
import { effectiveStatus, fulfillOrder, OrderError } from "@/lib/payments/orders";

export type Notice = {
  senderName?: string;
  amount?: number;
  paidAt?: string;
  receiptPath?: string;
  txid?: string;
  network?: string;
  submittedAt: string;
};

/** Kullanıcının "Ödemeyi yaptım" bildirimi → sipariş incelemeye (awaiting_review) alınır. */
export async function submitNotice(order: Order, input: Omit<Notice, "submittedAt">): Promise<Order> {
  if (order.provider !== "bank" && order.provider !== "crypto") throw new OrderError("Bu sipariş için bildirim gerekmez.");
  const status = effectiveStatus(order);
  if (status !== "awaiting_payment" && status !== "awaiting_review") {
    throw new OrderError(status === "expired" ? "Siparişin süresi dolmuş." : "Bu sipariş için bildirim yapılamaz.", 409);
  }

  let txid: string | null = null;
  if (order.provider === "crypto") {
    txid = String(input.txid ?? "").trim();
    if (!/^[A-Za-z0-9]{20,100}$/.test(txid)) throw new OrderError("Geçerli bir işlem hash'i (TXID) gir.");
  } else if (!String(input.senderName ?? "").trim()) {
    throw new OrderError("Gönderen ad soyad gerekli.");
  }

  try {
    const updated = await db
      .update(orders)
      .set({
        status: "awaiting_review",
        txid,
        notice: { ...input, submittedAt: new Date().toISOString() },
        updatedAt: new Date(),
      })
      .where(eq(orders.id, order.id))
      .returning();
    return updated[0];
  } catch (error) {
    if (isUniqueViolation(error, "txid")) throw new OrderError("Bu işlem hash'i başka bir siparişte kullanılmış.", 409);
    throw error;
  }
}

export async function approveManualOrder(input: {
  order: Order;
  adminId: string;
  receivedCents: number;
  confirmMismatch?: boolean;
  note?: string;
  ip?: string | null;
}) {
  const { order, adminId } = input;
  if (order.provider !== "bank" && order.provider !== "crypto") throw new OrderError("Yalnızca havale/kripto siparişleri elle onaylanır.");
  if (input.receivedCents !== order.amountCents && !input.confirmMismatch) {
    throw new OrderError(
      `Girilen tutar (${input.receivedCents}) sipariş tutarıyla (${order.amountCents}) uyuşmuyor. Yine de onaylamak için uyarıyı onayla.`,
      409,
    );
  }
  const result = await fulfillOrder(order.id, "admin");
  if (result.done) {
    await db
      .update(orders)
      .set({ reviewedBy: adminId, reviewedAt: new Date(), reviewNote: input.note ?? null, flag: input.receivedCents !== order.amountCents ? "amount_overridden" : null })
      .where(eq(orders.id, order.id));
  }
  await audit({
    actorId: adminId,
    action: "order.approve",
    entity: "order",
    entityId: order.id,
    meta: { orderNo: order.orderNo, received: input.receivedCents, expected: order.amountCents, alreadyDone: !result.done },
    ip: input.ip,
  });
  return result;
}

export async function rejectManualOrder(input: { order: Order; adminId: string; note?: string; ip?: string | null }) {
  const { order, adminId } = input;
  // Atomik: yalnızca ödenmemiş (bekleyen/incelemede) siparişler reddedilebilir
  const updated = await db
    .update(orders)
    .set({ status: "failed", reviewedBy: adminId, reviewedAt: new Date(), reviewNote: input.note ?? null, updatedAt: new Date() })
    .where(and(eq(orders.id, order.id), inArray(orders.status, ["pending", "awaiting_payment", "awaiting_review"])))
    .returning();
  if (!updated[0]) throw new OrderError("Bu sipariş reddedilemez (ödenmiş ya da zaten sonuçlanmış).", 409);
  await audit({ actorId: adminId, action: "order.reject", entity: "order", entityId: order.id, meta: { orderNo: order.orderNo, note: input.note ?? "" }, ip: input.ip });

  const rows = await db.select().from(users).where(eq(users.id, order.userId)).limit(1);
  const user: User | undefined = rows[0];
  if (user) {
    const base = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ?? "";
    await sendMail({ to: user.email, ...paymentRejectedTemplate(user.name, order.orderNo, input.note ?? "", `${base}/odeme/siparis/${order.orderNo}`) }).catch(() => undefined);
  }
  return updated[0];
}
