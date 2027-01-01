import "server-only";
import { sendReplyToPlatform } from "@/lib/reputation";

export async function runReviewSendReplyJob(payload: {
  inboxId?: string;
  businessId?: string;
}): Promise<Record<string, unknown>> {
  if (!payload.inboxId || !payload.businessId) {
    return { ok: false, error: "inboxId and businessId required" };
  }
  return sendReplyToPlatform({
    businessId: payload.businessId,
    inboxId: payload.inboxId,
  });
}

export async function runReviewAlertJob(payload: {
  inboxId?: string;
}): Promise<Record<string, unknown>> {
  // Bildirim ingest sırasında atıldı; job idempotent no-op / log
  return { ok: true, inboxId: payload.inboxId ?? null, note: "alert already emitted at ingest" };
}
