/**
 * FAZ 1 — Görev yaşam döngüsü: claim, complete, fail/retry, heartbeat.
 */
import "server-only";
import { automationDb } from "@/lib/automation/core/db";
import type {
  AutomationJob,
  CompleteJobInput,
  FailJobInput,
} from "@/lib/automation/types";

/** Exponential backoff (ms): 30s, 2m, 8m, 32m, 2h (cap). */
export function defaultBackoffMs(attempt: number): number {
  const base = 30_000;
  const ms = base * Math.pow(4, Math.max(0, attempt - 1));
  return Math.min(ms, 2 * 60 * 60 * 1000);
}

/**
 * Atomik claim (RPC). Worker bu fonksiyonu kullanır.
 */
export async function claimJobs(
  workerId: string,
  limit = 5,
  lockSeconds = 300
): Promise<AutomationJob[]> {
  const db = automationDb();
  const { data, error } = await db.rpc("dv_claim_automation_jobs", {
    p_worker_id: workerId,
    p_limit: limit,
    p_lock_seconds: lockSeconds,
  });
  if (error) {
    console.error("[automation] claim hata:", error.message);
    return [];
  }
  return (data ?? []) as AutomationJob[];
}

export async function completeJob(input: CompleteJobInput): Promise<boolean> {
  const db = automationDb();
  const { error } = await db
    .from("automation_jobs")
    .update({
      status: "COMPLETED",
      result: input.result ?? {},
      locked_by: null,
      locked_at: null,
      lock_expires_at: null,
      completed_at: new Date().toISOString(),
      error_code: null,
      error_message: null,
    })
    .eq("job_id", input.jobId)
    .eq("locked_by", input.workerId)
    .eq("status", "PROCESSING");

  if (error) {
    console.error("[automation] complete hata:", error.message);
    return false;
  }

  await db.from("automation_job_history").insert({
    job_id: input.jobId,
    attempt: -1, // gerçek attempt job satırından okunabilir; basit tutuyoruz
    status: "COMPLETED",
    worker_id: input.workerId,
  });

  return true;
}

export async function failJob(input: FailJobInput): Promise<boolean> {
  const db = automationDb();

  const { data: job } = await db
    .from("automation_jobs")
    .select("attempts, max_attempts, locked_by, status")
    .eq("job_id", input.jobId)
    .maybeSingle();

  if (!job || job.locked_by !== input.workerId || job.status !== "PROCESSING") {
    return false;
  }

  const attempts = Number(job.attempts ?? 1);
  const maxAttempts = Number(job.max_attempts ?? 5);
  const retryable = input.retryable !== false && attempts < maxAttempts;
  const delay = input.retryDelayMs ?? defaultBackoffMs(attempts);
  const nextRun = new Date(Date.now() + delay).toISOString();

  const { error } = await db
    .from("automation_jobs")
    .update({
      status: retryable ? "RETRY" : "FAILED",
      error_code: input.errorCode ?? null,
      error_message: String(input.errorMessage).slice(0, 2000),
      next_run_at: retryable ? nextRun : undefined,
      locked_by: null,
      locked_at: null,
      lock_expires_at: null,
      completed_at: retryable ? null : new Date().toISOString(),
    })
    .eq("job_id", input.jobId)
    .eq("locked_by", input.workerId);

  if (error) {
    console.error("[automation] fail hata:", error.message);
    return false;
  }

  await db.from("automation_job_history").insert({
    job_id: input.jobId,
    attempt: attempts,
    status: retryable ? "RETRY" : "FAILED",
    worker_id: input.workerId,
    error_code: input.errorCode ?? null,
    error_message: String(input.errorMessage).slice(0, 2000),
  });

  return true;
}

export async function heartbeat(
  workerId: string,
  meta: Record<string, unknown> = {}
): Promise<void> {
  const db = automationDb();
  await db.from("automation_worker_heartbeats").upsert(
    {
      worker_id: workerId,
      hostname: typeof process !== "undefined" ? process.env.HOSTNAME ?? null : null,
      last_seen_at: new Date().toISOString(),
      meta,
    },
    { onConflict: "worker_id" }
  );
}
