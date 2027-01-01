/**
 * FAZ 6 — Yorum işleme zinciri.
 */
import "server-only";
import { serviceDb } from "@/lib/serviceDb";
import { classifyReview, draftReply } from "@/lib/reputation/classify";
import type { ReviewSource } from "@/lib/reputation/types";

export type IngestInput = {
  businessId: string;
  source?: ReviewSource;
  externalId?: string | null;
  authorName?: string | null;
  authorKey?: string | null;
  rating?: number | null;
  comment?: string | null;
  receivedAt?: string;
};

export async function ingestAndClassify(input: IngestInput): Promise<{
  id: string | null;
  priority: string;
  sentiment: string;
  replyDraft: string;
  alerted: boolean;
  error?: string;
}> {
  const source = input.source ?? "manual";
  const classification = classifyReview({
    comment: input.comment,
    rating: input.rating ?? null,
  });
  const replyDraft = draftReply({
    authorName: input.authorName,
    sentiment: classification.sentiment,
    labels: classification.labels,
    comment: input.comment,
  });

  const db = serviceDb();

  // Sipariş eşleme — aynı telefon/isim son 14 gün (best-effort)
  let matchedOrderId: string | null = null;
  let matchedCustomerId: string | null = null;
  try {
    if (input.authorKey) {
      const since = new Date(Date.now() - 14 * 86400000).toISOString();
      const { data: orders } = await db
        .from("orders")
        .select("id, customer_id, customer_phone, customer_name")
        .eq("business_id", input.businessId)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(50);
      const key = input.authorKey.replace(/\D/g, "");
      const hit = (orders ?? []).find((o) => {
        const phone = String(o.customer_phone ?? "").replace(/\D/g, "");
        return key && phone && phone.endsWith(key.slice(-10));
      });
      if (hit) {
        matchedOrderId = String(hit.id);
        matchedCustomerId = hit.customer_id ? String(hit.customer_id) : null;
      }
    }
  } catch {
    /* ignore */
  }

  const row = {
    business_id: input.businessId,
    source,
    external_id: input.externalId ?? null,
    author_name: input.authorName ?? null,
    author_key: input.authorKey ?? null,
    rating: input.rating ?? null,
    comment: input.comment ?? null,
    received_at: input.receivedAt ?? new Date().toISOString(),
    sentiment: classification.sentiment,
    labels: classification.labels,
    priority: classification.priority,
    classification: {
      rationale: classification.rationale,
      confidence: classification.confidence,
    },
    matched_customer_id: matchedCustomerId,
    matched_order_id: matchedOrderId,
    reply_draft: replyDraft,
    reply_status: classification.sentiment === "negative" ? "pending_approval" : "draft",
    status: classification.sentiment === "negative" ? "alerted" : "classified",
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await db
    .from("review_inbox")
    .upsert(row, { onConflict: "business_id,source,external_id" })
    .select("id")
    .maybeSingle();

  if (error) {
    return {
      id: null,
      priority: classification.priority,
      sentiment: classification.sentiment,
      replyDraft,
      alerted: false,
      error: error.message,
    };
  }

  const id = data?.id ? String(data.id) : null;
  let alerted = false;

  if (classification.sentiment === "negative" && id) {
    try {
      // Personel kullanıcılarına bildirim (mevcut bizNotify)
      const { data: staff } = await db
        .from("business_staff")
        .select("user_id")
        .eq("business_id", input.businessId)
        .eq("active", true);
      for (const s of staff ?? []) {
        if (!s.user_id) continue;
        await db.from("notifications").insert({
          user_id: String(s.user_id),
          kind: "REVIEW",
          title: "Olumsuz müşteri yorumu",
          body: `Öncelik: ${classification.priority}. Yanıt taslağı onayınızı bekliyor.`,
          link: "/panel?s=reputation",
        });
        alerted = true;
      }
      await db
        .from("review_inbox")
        .update({ alert_sent_at: new Date().toISOString() })
        .eq("id", id);
    } catch {
      /* bildirim opsiyonel */
    }

    try {
      const automation = await import("@/lib/automation");
      await automation.emitAutomationEvent({
        businessId: input.businessId,
        eventType: "review.negative_detected",
        source: "reputation",
        payload: { inboxId: id, priority: classification.priority, labels: classification.labels },
        idempotencyKey: `review.negative:${id}`,
      });
      await automation.enqueueAutomationJob({
        businessId: input.businessId,
        jobType: "review.alert",
        priority: classification.priority === "critical" ? 10 : 30,
        payload: { inboxId: id },
        idempotencyKey: `review.alert:${id}`,
      });
    } catch {
      /* FAZ 1 yok */
    }
  }

  return {
    id,
    priority: classification.priority,
    sentiment: classification.sentiment,
    replyDraft,
    alerted,
  };
}

export async function approveReply(input: {
  businessId: string;
  inboxId: string;
  decision: "approve" | "reject";
  actorId: string;
  replyText?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const db = serviceDb();
  const { data: row } = await db
    .from("review_inbox")
    .select("*")
    .eq("id", input.inboxId)
    .eq("business_id", input.businessId)
    .maybeSingle();
  if (!row) return { ok: false, error: "Kayıt yok" };

  if (input.decision === "reject") {
    await db
      .from("review_inbox")
      .update({
        reply_status: "rejected",
        status: "ignored",
        approved_by: input.actorId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.inboxId);
    await db.from("review_reply_logs").insert({
      inbox_id: input.inboxId,
      business_id: input.businessId,
      action: "reject",
      actor_id: input.actorId,
    });
    return { ok: true };
  }

  const text = (input.replyText ?? row.reply_draft ?? "").trim();
  if (!text) return { ok: false, error: "Yanıt metni boş" };

  // Verilmemiş söz kontrolü (basit)
  const forbidden = ["ücretsiz iade garantisi", "paramı iade edeceğiz", "kesinlikle yarın"];
  const low = text.toLocaleLowerCase("tr-TR");
  if (forbidden.some((f) => low.includes(f))) {
    return { ok: false, error: "Yanıt yasaklı/taahhüt içeren ifade barındırıyor; düzenleyin." };
  }

  await db
    .from("review_inbox")
    .update({
      reply_status: "approved",
      reply_text: text,
      approved_by: input.actorId,
      status: "in_progress",
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.inboxId);

  await db.from("review_reply_logs").insert({
    inbox_id: input.inboxId,
    business_id: input.businessId,
    action: "approve",
    actor_id: input.actorId,
    payload: { length: text.length },
  });

  try {
    const automation = await import("@/lib/automation");
    await automation.enqueueAutomationJob({
      businessId: input.businessId,
      jobType: "review.send_reply",
      priority: 20,
      payload: { inboxId: input.inboxId, businessId: input.businessId },
      idempotencyKey: `review.send_reply:${input.inboxId}`,
    });
  } catch {
    /* manuel publish endpoint kullanılabilir */
  }

  return { ok: true };
}

/**
 * Platforma gönderim — Google/Meta API yoksa not_configured.
 * Sahte "sent" yok.
 */
export async function sendReplyToPlatform(input: {
  businessId: string;
  inboxId: string;
}): Promise<{ ok: boolean; status: string; error?: string }> {
  const db = serviceDb();
  const { data: row } = await db
    .from("review_inbox")
    .select("*")
    .eq("id", input.inboxId)
    .eq("business_id", input.businessId)
    .maybeSingle();
  if (!row) return { ok: false, status: "failed", error: "Kayıt yok" };
  if (row.reply_status !== "approved" && row.reply_status !== "sending") {
    return { ok: false, status: String(row.reply_status), error: "Onaylı yanıt yok" };
  }

  const source = String(row.source);
  if (source === "google" || source === "meta") {
    // Token + review reply API
    let connected = false;
    try {
      const { data: conns } = await db
        .from("integration_connections")
        .select("id, status, provider")
        .eq("business_id", input.businessId)
        .eq("status", "connected");
      connected = (conns ?? []).some((c) =>
        source === "google"
          ? String(c.provider).startsWith("google")
          : ["meta", "facebook_page", "instagram"].includes(String(c.provider))
      );
    } catch {
      connected = false;
    }

    if (!connected) {
      await db
        .from("review_inbox")
        .update({
          reply_status: "not_configured",
          reply_error: "Platform bağlantısı yok",
          updated_at: new Date().toISOString(),
        })
        .eq("id", input.inboxId);
      return { ok: false, status: "not_configured", error: "Platform bağlantısı yok" };
    }

    // API çağrısı henüz tam değil — sahte sent yok
    await db
      .from("review_inbox")
      .update({
        reply_status: "failed",
        reply_error:
          "Bağlantı var; Google/Meta review reply API hedef resource id eksik. Sahte gönderim yapılmadı.",
        platform_result: { phase: 6, next: "Bind external review id + reply endpoint" },
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.inboxId);

    await db.from("review_reply_logs").insert({
      inbox_id: input.inboxId,
      business_id: input.businessId,
      action: "send_failed_honest",
      payload: { reason: "api_not_fully_wired" },
    });

    return {
      ok: false,
      status: "failed",
      error: "Platform reply API tam bağlanmadı; sent olarak işaretlenmedi.",
    };
  }

  // manual/internal — iç kayıt "sent" (dış platform yok)
  await db
    .from("review_inbox")
    .update({
      reply_status: "sent",
      platform_reply_id: `internal:${input.inboxId}`,
      platform_result: { channel: "internal" },
      status: "resolved",
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.inboxId);

  await db.from("review_reply_logs").insert({
    inbox_id: input.inboxId,
    business_id: input.businessId,
    action: "sent_internal",
  });

  return { ok: true, status: "sent" };
}
