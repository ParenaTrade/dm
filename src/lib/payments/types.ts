import type { Order, User } from "@/db/schema";
import type { ProviderId } from "@/lib/env";

export type PaymentInit =
  | { kind: "redirect"; url: string }
  | { kind: "iframe"; url: string }
  | { kind: "instructions"; url: string }
  | { kind: "done" };

export type PaymentContext = { ip: string; baseUrl: string };

export interface PaymentProvider {
  id: ProviderId;
  /** Env tam mı? */
  isEnabled(): boolean;
  createPayment(order: Order, user: User, ctx: PaymentContext): Promise<PaymentInit>;
}

export const CARD_TTL_MS = 30 * 60_000;
export const MANUAL_TTL_MS = 48 * 3600_000;
