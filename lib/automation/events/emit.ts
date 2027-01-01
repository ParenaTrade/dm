/**
 * FAZ 1 — Olay yayınlama.
 * Hata ana iş akışını ENGELLEMEZ (trackEvent ile aynı felsefe).
 */
import "server-only";
import { automationDb } from "@/lib/automation/core/db";
import type { AutomationEvent, EmitEventInput } from "@/lib/automation/types";

function toIso(v?: Date | string): string {
  if (!v) return new Date().toISOString();
  if (v instanceof Date) return v.toISOString();
  return new Date(v).toISOString();
}

/**
 * Merkezi olay yazar. Aynı idempotency_key ile tekrar çağrı güvenlidir (unique index).
 * Tablo yoksa veya DB hatası olursa null döner; çağıran akışı bozmaz.
 */
export async function emitAutomationEvent(
  input: EmitEventInput
): Promise<AutomationEvent | null> {
  try {
    const db = automationDb();
    const row = {
      business_id: input.businessId ?? null,
      event_type: String(input.eventType).slice(0, 96),
      source: String(input.source ?? "system").slice(0, 64),
      payload: input.payload ?? {},
      occurred_at: toIso(input.occurredAt),
      received_at: new Date().toISOString(),
      status: "received" as const,
      correlation_id: input.correlationId ?? null,
      idempotency_key: input.idempotencyKey ?? null,
    };

    const { data, error } = await db
      .from("automation_events")
      .insert(row)
      .select("*")
      .maybeSingle();

    if (error) {
      // Unique violation → aynı olay zaten var; sessizce yok say.
      if (error.code === "23505" && input.idempotencyKey) {
        const { data: existing } = await db
          .from("automation_events")
          .select("*")
          .eq("idempotency_key", input.idempotencyKey)
          .maybeSingle();
        return (existing as AutomationEvent) ?? null;
      }
      console.debug("[automation] emit atlandı:", error.message);
      return null;
    }
    return data as AutomationEvent;
  } catch (e) {
    console.debug("[automation] emit hata:", e instanceof Error ? e.message : e);
    return null;
  }
}
