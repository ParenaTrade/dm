/**
 * FAZ 1 — Automation jobs API (worker + admin okuma).
 *
 * Mevcut GET /api/automation (cron follow-up) KORUNUR; bu route yenidir.
 *
 * Auth:
 * - Worker: Authorization: Bearer <AUTOMATION_WORKER_SECRET>
 * - Admin paneli: mevcut oturum + admin rolü (okuma)
 */
import { NextResponse } from "next/server";
import {
  claimJobs,
  completeJob,
  failJob,
  heartbeat,
} from "@/lib/automation";
import { serviceDb } from "@/lib/serviceDb";

export const dynamic = "force-dynamic";

function workerAuthorized(req: Request): boolean {
  const secret = process.env.AUTOMATION_WORKER_SECRET;
  if (!secret) return false;
  const auth = req.headers.get("authorization") ?? "";
  return auth === `Bearer ${secret}`;
}

/** Worker: claim + heartbeat. Admin: liste (service role ile sınırlı). */
export async function GET(req: Request) {
  const url = new URL(req.url);

  // Worker heartbeat
  if (url.searchParams.get("action") === "heartbeat") {
    if (!workerAuthorized(req)) {
      return NextResponse.json({ error: "yetkisiz" }, { status: 401 });
    }
    const workerId = url.searchParams.get("workerId") ?? "unknown";
    await heartbeat(workerId, { via: "http" });
    return NextResponse.json({ ok: true });
  }

  // Worker claim
  if (url.searchParams.get("action") === "claim") {
    if (!workerAuthorized(req)) {
      return NextResponse.json({ error: "yetkisiz" }, { status: 401 });
    }
    const workerId = String(url.searchParams.get("workerId") ?? "").trim();
    if (workerId.length < 3) {
      return NextResponse.json({ error: "workerId gerekli" }, { status: 400 });
    }
    const limit = Math.min(20, Math.max(1, Number(url.searchParams.get("limit") ?? 5)));
    const jobs = await claimJobs(workerId, limit);
    await heartbeat(workerId, { claimed: jobs.length });
    return NextResponse.json({ ok: true, jobs });
  }

  // Basit durum özeti (worker secret veya ileride admin session)
  if (!workerAuthorized(req)) {
    return NextResponse.json({ error: "yetkisiz" }, { status: 401 });
  }

  const db = serviceDb();
  const { data: pending } = await db
    .from("automation_jobs")
    .select("status", { count: "exact", head: false })
    .in("status", ["PENDING", "RETRY", "PROCESSING", "FAILED"]);

  const counts: Record<string, number> = {};
  for (const row of pending ?? []) {
    const s = String((row as { status?: string }).status ?? "UNKNOWN");
    counts[s] = (counts[s] ?? 0) + 1;
  }

  return NextResponse.json({ ok: true, counts });
}

/** Worker: complete / fail */
export async function POST(req: Request) {
  if (!workerAuthorized(req)) {
    return NextResponse.json({ error: "yetkisiz" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "geçersiz gövde" }, { status: 400 });

  const action = String(body.action ?? "");
  const workerId = String(body.workerId ?? "").trim();
  const jobId = String(body.jobId ?? "").trim();

  if (!workerId || !jobId) {
    return NextResponse.json({ error: "workerId ve jobId gerekli" }, { status: 400 });
  }

  if (action === "complete") {
    const ok = await completeJob({
      jobId,
      workerId,
      result: (body.result as Record<string, unknown>) ?? {},
    });
    return NextResponse.json({ ok });
  }

  if (action === "fail") {
    const ok = await failJob({
      jobId,
      workerId,
      errorCode: body.errorCode ? String(body.errorCode) : undefined,
      errorMessage: String(body.errorMessage ?? "unknown"),
      retryable: body.retryable !== false,
      retryDelayMs: body.retryDelayMs != null ? Number(body.retryDelayMs) : undefined,
    });
    return NextResponse.json({ ok });
  }

  if (action === "heartbeat") {
    await heartbeat(workerId, (body.meta as Record<string, unknown>) ?? {});
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "bilinmeyen action" }, { status: 400 });
}
