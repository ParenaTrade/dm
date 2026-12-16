import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { bankAccounts, cryptoWallets, type Plan } from "@/db/schema";
import { configuredProviders, cryptoMode, providerCurrencies, type ProviderId } from "@/lib/env";
import { priceForProvider } from "@/lib/payments/orders";
import { bankProvider } from "@/lib/payments/providers/bank";
import { cryptoProvider } from "@/lib/payments/providers/crypto";
import { paytrProvider } from "@/lib/payments/providers/paytr";
import { simulatedProvider } from "@/lib/payments/providers/simulated";
import { stripeProvider } from "@/lib/payments/providers/stripe";
import type { PaymentProvider } from "@/lib/payments/types";

export const PROVIDERS: Record<ProviderId, PaymentProvider> = {
  paytr: paytrProvider,
  stripe: stripeProvider,
  bank: bankProvider,
  crypto: cryptoProvider,
  simulated: simulatedProvider,
};

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  paytr: "Kredi / banka kartı (PayTR)",
  stripe: "Kredi / banka kartı (Stripe)",
  bank: "Havale / EFT",
  crypto: "Kripto (USDT / USDC)",
  simulated: "Simülasyon (yalnızca geliştirme)",
};

export type PaymentMethod = { provider: ProviderId; label: string; currency: string; amountCents: number };

/** Plan için şu an kullanılabilir ödeme yöntemleri: env tam + fiyat tanımlı + (havale/kripto için) hesap/cüzdan var. */
export async function listAvailableMethods(plan: Plan): Promise<PaymentMethod[]> {
  const out: PaymentMethod[] = [];
  for (const provider of configuredProviders()) {
    if (providerCurrencies(provider).length === 0) continue;
    const price = await priceForProvider(plan, provider);
    if (!price || price.amountCents <= 0) continue;

    if (provider === "bank") {
      const rows = await db.select({ id: bankAccounts.id }).from(bankAccounts).where(and(eq(bankAccounts.active, true), eq(bankAccounts.currency, price.currency))).limit(1);
      if (!rows[0]) continue;
    }
    if (provider === "crypto" && cryptoMode() === "manual") {
      const rows = await db.select({ id: cryptoWallets.id }).from(cryptoWallets).where(eq(cryptoWallets.active, true)).limit(1);
      if (!rows[0]) continue;
    }
    out.push({ provider, label: PROVIDER_LABELS[provider], currency: price.currency, amountCents: price.amountCents });
  }
  return out;
}
