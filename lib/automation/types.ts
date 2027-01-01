/**
 * FAZ 1 — Automation Core tipleri.
 * Mevcut analytics_events / audit_logs ile karıştırılmaz.
 */

export type AutomationEventStatus =
  | "received"
  | "processing"
  | "processed"
  | "failed"
  | "ignored";

export type AutomationJobStatus =
  | "PENDING"
  | "PROCESSING"
  | "COMPLETED"
  | "RETRY"
  | "FAILED"
  | "MANUAL_REVIEW"
  | "CANCELLED";

/** Bilinen olay türleri (genişletilebilir; DB serbest text tutar). */
export type KnownEventType =
  | "order.created"
  | "order.completed"
  | "order.cancelled"
  | "campaign.created"
  | "campaign.published"
  | "campaign.expired"
  | "business.created"
  | "business.updated"
  | "review.received"
  | "review.negative_detected"
  | "lead.created"
  | "lead.followed_up"
  | "revenue.updated"
  | "account.connected"
  | "automation.failed"
  | "system.health";

/** Bilinen görev türleri. */
export type KnownJobType =
  | "notify.business"
  | "ai.analyse_order"
  | "ai.growth_refresh"
  | "review.classify"
  | "review.draft_reply"
  | "sync.metrics"
  | "integration.sync"
  | "system.noop"; // worker smoke test

export type AutomationEvent = {
  event_id: string;
  business_id: string | null;
  event_type: string;
  source: string;
  payload: Record<string, unknown>;
  occurred_at: string;
  received_at: string;
  status: AutomationEventStatus;
  correlation_id: string | null;
  idempotency_key: string | null;
  error_message: string | null;
  created_at: string;
};

export type AutomationJob = {
  job_id: string;
  business_id: string | null;
  event_id: string | null;
  job_type: string;
  priority: number;
  status: AutomationJobStatus;
  attempts: number;
  max_attempts: number;
  next_run_at: string;
  locked_by: string | null;
  locked_at: string | null;
  lock_expires_at: string | null;
  payload: Record<string, unknown>;
  result: Record<string, unknown> | null;
  error_code: string | null;
  error_message: string | null;
  idempotency_key: string | null;
  correlation_id: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};

export type EmitEventInput = {
  businessId?: string | null;
  eventType: string;
  source?: string;
  payload?: Record<string, unknown>;
  occurredAt?: Date | string;
  correlationId?: string | null;
  idempotencyKey?: string | null;
};

export type EnqueueJobInput = {
  businessId?: string | null;
  eventId?: string | null;
  jobType: string;
  priority?: number;
  payload?: Record<string, unknown>;
  maxAttempts?: number;
  runAt?: Date | string;
  idempotencyKey?: string | null;
  correlationId?: string | null;
};

export type CompleteJobInput = {
  jobId: string;
  workerId: string;
  result?: Record<string, unknown>;
};

export type FailJobInput = {
  jobId: string;
  workerId: string;
  errorCode?: string;
  errorMessage: string;
  /** true ise max_attempts aşılmamışsa RETRY, aşıldıysa FAILED */
  retryable?: boolean;
  /** bir sonraki deneme gecikmesi (ms). Yoksa exponential backoff. */
  retryDelayMs?: number;
};
