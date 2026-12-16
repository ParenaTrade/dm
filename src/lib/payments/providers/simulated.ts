import { isProviderConfigured, simulatedAllowed } from "@/lib/env";
import type { PaymentProvider } from "@/lib/payments/types";

/** YALNIZCA geliştirme: NODE_ENV !== production ve PAYMENTS_ALLOW_SIMULATED=1. */
export const simulatedProvider: PaymentProvider = {
  id: "simulated",
  isEnabled: () => simulatedAllowed() && isProviderConfigured("simulated"),
  async createPayment(order) {
    if (!simulatedAllowed()) throw new Error("Simülasyon ödemesi bu ortamda kapalı");
    return { kind: "done" };
  },
};
