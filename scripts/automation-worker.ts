/**
 * FAZ 1 — Minimal Automation Worker (iskelet).
 *
 * Çalıştırma (ayrı process, Vercel dışı):
 *   AUTOMATION_WORKER_SECRET=... \
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *   npx tsx scripts/automation-worker.ts
 *
 * Veya HTTP üzerinden:
 *   Worker → GET /api/automation/jobs?action=claim&workerId=...
 *
 * Bu iskelet:
 * - heartbeat atar
 * - job claim eder
 * - bilinen job_type'lara göre işler (şimdilik noop / sync.metrics)
 * - complete / fail eder
 *
 * Gerçek AI / Meta / Google handler'ları FAZ 2+ ile eklenir.
 */

import {
  claimJobs,
  completeJob,
  failJob,
  heartbeat,
  type AutomationJob,
} from "../lib/automation";

const WORKER_ID =
  process.env.AUTOMATION_WORKER_ID ??
  `worker-${process.env.HOSTNAME ?? "local"}-${process.pid}`;

const POLL_MS = Number(process.env.AUTOMATION_POLL_MS ?? 5000);
const CLAIM_LIMIT = Number(process.env.AUTOMATION_CLAIM_LIMIT ?? 5);

async function handleJob(job: AutomationJob): Promise<void> {
  const started = Date.now();
  console.log(`[worker] processing ${job.job_id} type=${job.job_type} attempt=${job.attempts}`);

  try {
    switch (job.job_type) {
      case "system.noop":
        await completeJob({
          jobId: job.job_id,
          workerId: WORKER_ID,
          result: { noop: true, durationMs: Date.now() - started },
        });
        break;

      case "sync.metrics":
        // FAZ 1: yalnızca iskelet — gerçek metrik toplama FAZ 2.
        // Burada "işlendi" kabul edilir; ileride orders → revenue snapshot güncellemesi gelir.
        await completeJob({
          jobId: job.job_id,
          workerId: WORKER_ID,
          result: {
            synced: true,
            orderId: job.payload?.orderId ?? null,
            note: "FAZ1 skeleton — metrics pipeline FAZ2",
            durationMs: Date.now() - started,
          },
        });
        break;

      default:
        // Bilinmeyen tip: MANUAL_REVIEW yerine retryable fail (geliştirme aşaması)
        await failJob({
          jobId: job.job_id,
          workerId: WORKER_ID,
          errorCode: "UNKNOWN_JOB_TYPE",
          errorMessage: `Handler yok: ${job.job_type}`,
          retryable: false,
        });
        break;
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await failJob({
      jobId: job.job_id,
      workerId: WORKER_ID,
      errorCode: "HANDLER_EXCEPTION",
      errorMessage: msg,
      retryable: true,
    });
  }
}

async function loop(): Promise<void> {
  console.log(`[worker] started id=${WORKER_ID} poll=${POLL_MS}ms`);
  await heartbeat(WORKER_ID, { phase: "start" });

  for (;;) {
    try {
      await heartbeat(WORKER_ID, { phase: "poll" });
      const jobs = await claimJobs(WORKER_ID, CLAIM_LIMIT);
      if (jobs.length === 0) {
        await sleep(POLL_MS);
        continue;
      }
      for (const job of jobs) {
        await handleJob(job);
      }
    } catch (e) {
      console.error("[worker] loop error:", e instanceof Error ? e.message : e);
      await sleep(POLL_MS);
    }
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

// Doğrudan çalıştırma
loop().catch((e) => {
  console.error("[worker] fatal:", e);
  process.exit(1);
});
