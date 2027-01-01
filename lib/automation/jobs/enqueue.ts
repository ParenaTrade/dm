/**
 * FAZ 1 — Görev kuyruğuna ekleme.
 */
import "server-only";
import { automationDb } from "@/lib/automation/core/db";
import type { AutomationJob, EnqueueJobInput } from "@/lib/automation/types";

function toIso(v?: Date | string): string {
  if (!v) return new Date().toISOString();
  if (v instanceof Date) return v.toISOString();
  return new Date(v).toISOString();
}

/**
 * Görev ekler. Aynı idempotency_key ile tekrar çağrı mevcut kaydı döner.
 * Tablo yoksa null; ana akışı bozmaz.
 */
export async function enqueueAutomationJob(
  input: EnqueueJobInput
): Promise<AutomationJob | null> {
  try {
    const db = automationDb();
    const row = {
      business_id: input.businessId ?? null,
      event_id: input.eventId ?? null,
      job_type: String(input.jobType).slice(0, 96),
      priority: Math.max(0, Math.min(1000, input.priority ?? 100)),
      status: "PENDING" as const,
      attempts: 0,
      max_attempts: Math.max(1, input.maxAttempts ?? 5),
      next_run_at: toIso(input.runAt),
      payload: input.payload ?? {},
      idempotency_key: input.idempotencyKey ?? null,
      correlation_id: input.correlationId ?? null,
    };

    const { data, error } = await db
      .from("automation_jobs")
      .insert(row)
      .select("*")
      .maybeSingle();

    if (error) {
      if (error.code === "23505" && input.idempotencyKey) {
        const { data: existing } = await db
          .from("automation_jobs")
          .select("*")
          .eq("idempotency_key", input.idempotencyKey)
          .maybeSingle();
        return (existing as AutomationJob) ?? null;
      }
      console.debug("[automation] enqueue atlandı:", error.message);
      return null;
    }
    return data as AutomationJob;
  } catch (e) {
    console.debug("[automation] enqueue hata:", e instanceof Error ? e.message : e);
    return null;
  }
}
