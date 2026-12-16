/**
 * Ortam doğrulama. Eksik zorunlu env varsa ilgili ödeme yöntemi KAPALI sayılır
 * (uygulama çökmez, yöntem arayüzde görünmez).
 */
export type ProviderId = "paytr" | "stripe" | "bank" | "crypto" | "simulated";

const has = (name: string) => Boolean(process.env[name]?.trim());

export function requestedProviders(): ProviderId[] {
  const raw = (process.env.PAYMENTS_ENABLED ?? "").split(",").map((s) => s.trim().toLowerCase());
  const out = raw.filter((s): s is ProviderId => ["paytr", "stripe", "bank", "crypto"].includes(s));
  if (simulatedAllowed()) out.push("simulated");
  return Array.from(new Set(out));
}

/** "simulated" yalnızca geliştirmede ve açıkça izin verilirse. */
export function simulatedAllowed(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.PAYMENTS_ALLOW_SIMULATED === "1";
}

export function missingEnv(id: ProviderId): string[] {
  const need: Record<ProviderId, string[]> = {
    paytr: ["PAYTR_MERCHANT_ID", "PAYTR_MERCHANT_KEY", "PAYTR_MERCHANT_SALT"],
    stripe: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"],
    bank: [],
    crypto: [],
    simulated: [],
  };
  return need[id].filter((name) => !has(name));
}

export function configuredProviders(): ProviderId[] {
  return requestedProviders().filter((id) => missingEnv(id).length === 0);
}

export function isProviderConfigured(id: ProviderId): boolean {
  return configuredProviders().includes(id);
}

export function cryptoMode(): "manual" | "nowpayments" {
  return process.env.CRYPTO_MODE === "nowpayments" && has("NOWPAYMENTS_API_KEY") && has("NOWPAYMENTS_IPN_SECRET")
    ? "nowpayments"
    : "manual";
}

/** Sağlayıcının kabul ettiği para birimleri (öncelik sırasıyla). */
export function providerCurrencies(id: ProviderId): string[] {
  switch (id) {
    case "paytr":
    case "bank":
      return ["TRY"];
    case "stripe":
      return (process.env.STRIPE_CURRENCIES ?? "usd").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
    case "crypto":
      return ["USD"];
    case "simulated":
      return ["TRY", "USD"];
  }
}

export function paytrConfig() {
  return {
    merchantId: process.env.PAYTR_MERCHANT_ID ?? "",
    merchantKey: process.env.PAYTR_MERCHANT_KEY ?? "",
    merchantSalt: process.env.PAYTR_MERCHANT_SALT ?? "",
    testMode: process.env.PAYTR_TEST_MODE === "0" ? "0" : "1", // güvenli varsayılan: test
  };
}

/** Üretimde tehlikeli yapılandırmaları uyarır (konsol). */
export function productionWarnings(): string[] {
  const warnings: string[] = [];
  if (process.env.NODE_ENV === "production") {
    if (!has("NEXT_PUBLIC_SITE_URL")) warnings.push("NEXT_PUBLIC_SITE_URL tanımlı değil (e-posta bağlantıları yanlış olabilir)");
    if (requestedProviders().length === 0) warnings.push("PAYMENTS_ENABLED boş: hiçbir ödeme yöntemi açık değil");
    if (!has("RESEND_API_KEY") && !has("SMTP_HOST")) warnings.push("E-posta sağlayıcısı yok: doğrulama e-postaları gönderilemez");
    if (process.env.PAYMENTS_ALLOW_SIMULATED === "1") warnings.push("PAYMENTS_ALLOW_SIMULATED üretimde yok sayılır");
  }
  return warnings;
}
