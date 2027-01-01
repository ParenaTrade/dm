/**
 * FAZ 1 — Automation Core public API.
 *
 * Kullanım (sunucu tarafı):
 *   import { emitAutomationEvent, enqueueAutomationJob } from "@/lib/automation";
 *
 * Worker:
 *   import { claimJobs, completeJob, failJob, heartbeat } from "@/lib/automation";
 */

export type {
  AutomationEvent,
  AutomationJob,
  AutomationEventStatus,
  AutomationJobStatus,
  EmitEventInput,
  EnqueueJobInput,
  CompleteJobInput,
  FailJobInput,
  KnownEventType,
  KnownJobType,
} from "@/lib/automation/types";

export { emitAutomationEvent } from "@/lib/automation/events/emit";
export { enqueueAutomationJob } from "@/lib/automation/jobs/enqueue";
export {
  claimJobs,
  completeJob,
  failJob,
  heartbeat,
  defaultBackoffMs,
} from "@/lib/automation/jobs/lifecycle";

/**
 * Sipariş sonrası güvenli tetikleyici.
 * Ana sipariş akışını ASLA bozmaz.
 */
export async function onOrderCreated(opts: {
  orderId: string;
  businessId: string;
  source: "VOICE" | "WEB";
  totalCents: number;
  customerId?: string | null;
}): Promise<void> {
  try {
    const { emitAutomationEvent } = await import("@/lib/automation/events/emit");
    const { enqueueAutomationJob } = await import("@/lib/automation/jobs/enqueue");

    const idempotency = `order.created:${opts.orderId}`;
    const event = await emitAutomationEvent({
      businessId: opts.businessId,
      eventType: "order.created",
      source: opts.source === "VOICE" ? "voice" : "web",
      payload: {
        orderId: opts.orderId,
        totalCents: opts.totalCents,
        customerId: opts.customerId ?? null,
      },
      idempotencyKey: idempotency,
    });

    // FAZ 1: yalnızca hafif metrik/senkron görevi. Ağır AI FAZ 2+.
    await enqueueAutomationJob({
      businessId: opts.businessId,
      eventId: event?.event_id ?? null,
      jobType: "sync.metrics",
      priority: 50,
      payload: {
        orderId: opts.orderId,
        totalCents: opts.totalCents,
        reason: "order.created",
      },
      idempotencyKey: `sync.metrics:order:${opts.orderId}`,
      correlationId: event?.event_id ?? null,
    });
  } catch (e) {
    console.debug(
      "[automation] onOrderCreated atlandı:",
      e instanceof Error ? e.message : e
    );
  }
}
