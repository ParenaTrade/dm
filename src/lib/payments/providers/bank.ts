import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { bankAccounts, orders } from "@/db/schema";
import { isProviderConfigured } from "@/lib/env";
import type { PaymentProvider } from "@/lib/payments/types";

export const bankProvider: PaymentProvider = {
  id: "bank",
  isEnabled: () => isProviderConfigured("bank"),
  async createPayment(order) {
    const accounts = await db
      .select({ id: bankAccounts.id })
      .from(bankAccounts)
      .where(and(eq(bankAccounts.active, true), eq(bankAccounts.currency, order.currency)))
      .limit(1);
    if (!accounts[0]) throw new Error("Havale için tanımlı banka hesabı yok");
    await db.update(orders).set({ status: "awaiting_payment", updatedAt: new Date() }).where(eq(orders.id, order.id));
    return { kind: "instructions", url: `/odeme/siparis/${order.orderNo}` };
  },
};
