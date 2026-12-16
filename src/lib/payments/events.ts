import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { paymentEvents } from "@/db/schema";

/**
 * Webhook olayını TEK SEFER işler. Önce payment_events'e yazılır; çakışırsa (zaten işlendi) fn çalışmaz.
 * fn hata verirse kayıt silinir ve hata yeniden fırlatılır; böylece sağlayıcı olayı tekrar dener ve ödeme kaybolmaz.
 */
export async function processOnce<T>(
  provider: string,
  eventId: string,
  payload: Record<string, unknown>,
  fn: () => Promise<T>,
): Promise<{ duplicate: true } | { duplicate: false; result: T }> {
  const inserted = await db
    .insert(paymentEvents)
    .values({ provider, eventId, payload })
    .onConflictDoNothing()
    .returning({ eventId: paymentEvents.eventId });
  if (!inserted[0]) return { duplicate: true };
  try {
    return { duplicate: false, result: await fn() };
  } catch (error) {
    await db.delete(paymentEvents).where(and(eq(paymentEvents.provider, provider), eq(paymentEvents.eventId, eventId)));
    throw error;
  }
}
