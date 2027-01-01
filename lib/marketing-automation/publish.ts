/**
 * FAZ 5 — Yayın denemesi.
 * Bağlantı/token yoksa NOT_CONFIGURED; asla sahte published.
 * Gerçek Graph API çağrıları token + izin gerektirir; iskelet dürüst hata döner.
 */
import "server-only";
import { serviceDb } from "@/lib/serviceDb";
import type { MarketingPlanItem, PublishAttemptResult, PublishChannel } from "@/lib/marketing-automation/types";

export async function attemptPublish(input: {
  businessId: string;
  planId: string;
  item: MarketingPlanItem;
  approvedBy?: string | null;
  jobId?: string | null;
}): Promise<PublishAttemptResult> {
  const { item, businessId, planId } = input;

  if (item.status === "not_configured") {
    return logAndReturn(input, {
      ok: false,
      status: "not_configured",
      code: "NOT_CONFIGURED",
      error: `${item.channel} için platform bağlantısı yok veya yapılandırılmamış.`,
    });
  }

  if (item.status === "rejected") {
    return logAndReturn(input, {
      ok: false,
      status: "rejected",
      code: "REJECTED",
      error: "Madde reddedildi; yayınlanmaz.",
    });
  }

  if (item.status !== "approved" && item.status !== "publishing") {
    return logAndReturn(input, {
      ok: false,
      status: item.status,
      error: "Yayın için madde onaylı olmalı (LEVEL 2).",
    });
  }

  // internal_campaign / seo_meta: platform dışı — panelde kayıt = "published" (iç sistem)
  if (item.channel === "internal_campaign" || item.channel === "seo_meta") {
    return logAndReturn(input, {
      ok: true,
      status: "published",
      code: "OK",
      platformPostId: `internal:${item.id}`,
      platformResult: {
        channel: item.channel,
        note: "İç taslak onaylandı. Gerçek kampanya kaydı mevcut panel formları ile yapılır.",
      },
    });
  }

  // Harici kanallar: token kontrolü
  const tokenOk = await hasUsableToken(businessId, item.channel);
  if (!tokenOk) {
    return logAndReturn(input, {
      ok: false,
      status: "not_configured",
      code: "NO_TOKEN",
      error: "Geçerli OAuth token yok. FAZ 3 bağlantısını tamamlayın.",
    });
  }

  // Gerçek publish API çağrısı — üretimde Meta/Google SDK ile doldurulur.
  // Şimdilik bilinçli olarak API_ERROR yerine açıklayıcı not:
  // Token var ama publish endpoint'i (page id, ig user id, ad account) seçimi eksik olabilir.
  return logAndReturn(input, {
    ok: false,
    status: "failed",
    code: "API_ERROR",
    error:
      "Token mevcut ancak hedef hesap seçimi (Page ID / IG Business ID / Ad Account) ve publish API çağrısı henüz tamamlanmadı. Sahte platform post id üretilmez.",
    platformResult: {
      phase: 5,
      next: "Select default page/ad account in connection metadata, then enable Graph publish.",
    },
  });
}

async function hasUsableToken(businessId: string, channel: PublishChannel): Promise<boolean> {
  try {
    const db = serviceDb();
    const providers =
      channel === "google_ads"
        ? ["google", "google_ads"]
        : ["meta", "instagram", "facebook_page", "meta_ads"];

    const { data: conns } = await db
      .from("integration_connections")
      .select("id, status, provider")
      .eq("business_id", businessId)
      .in("provider", providers)
      .eq("status", "connected");

    if (!conns?.length) return false;

    const ids = conns.map((c) => c.id);
    const { data: tokens } = await db
      .from("integration_tokens")
      .select("connection_id")
      .in("connection_id", ids)
      .limit(1);

    return (tokens?.length ?? 0) > 0;
  } catch {
    return false;
  }
}

async function logAndReturn(
  input: {
    businessId: string;
    planId: string;
    item: MarketingPlanItem;
    approvedBy?: string | null;
    jobId?: string | null;
  },
  result: PublishAttemptResult
): Promise<PublishAttemptResult> {
  try {
    const db = serviceDb();
    await db.from("marketing_publish_logs").insert({
      business_id: input.businessId,
      plan_id: input.planId,
      item_id: input.item.id,
      channel: input.item.channel,
      status: result.status,
      platform_post_id: result.platformPostId ?? null,
      platform_result: result.platformResult ?? null,
      error_message: result.error ?? null,
      approved_by: input.approvedBy ?? null,
      job_id: input.jobId ?? null,
    });
  } catch {
    /* migration yoksa log atlanır */
  }
  return result;
}
