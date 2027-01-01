/**
 * FAZ 5 — Pazarlama planı üretici.
 * Mevcut lib/ai şablonlarını kullanır; yeni form dayatmaz.
 * Platform yayını burada yapılmaz — sadece taslak + takvim.
 */
import "server-only";
import { randomUUID } from "node:crypto";
import {
  generateSocial,
  generateStory,
  generateVideoScript,
  suggestCampaign,
  type BusinessSnapshot,
} from "@/lib/ai";
import type {
  MarketingPlan,
  MarketingPlanItem,
  PublishMode,
} from "@/lib/marketing-automation/types";

export type BuildPlanInput = {
  businessId: string;
  snapshot: BusinessSnapshot;
  goal?: string;
  mode?: PublishMode;
  connections?: {
    instagram?: boolean;
    facebook?: boolean;
    metaAds?: boolean;
    googleAds?: boolean;
  };
};

function item(
  partial: Omit<MarketingPlanItem, "id" | "status"> & { status?: MarketingPlanItem["status"] }
): MarketingPlanItem {
  return {
    id: randomUUID(),
    status: partial.status ?? "draft",
    channel: partial.channel,
    title: partial.title,
    body: partial.body,
    hashtags: partial.hashtags,
    scheduledAt: partial.scheduledAt,
    platformPostId: partial.platformPostId,
    platformResult: partial.platformResult,
    error: partial.error,
    estimate: partial.estimate,
  };
}

export function buildMarketingAutomationPlan(input: BuildPlanInput): MarketingPlan {
  const goal = (input.goal ?? "görünürlük").slice(0, 120);
  const snap = input.snapshot;
  const c = input.connections ?? {};
  const items: MarketingPlanItem[] = [];
  const limitations: string[] = [];
  const sources = ["lib/ai templates", "business snapshot"];

  const campaign = suggestCampaign(snap, goal);
  items.push(
    item({
      channel: "internal_campaign",
      title: campaign.title,
      body: [
        campaign.description,
        `İndirim: %${campaign.discountPercent}`,
        `Min sepet: ${(campaign.minBasketCents / 100).toFixed(0)} TL`,
        `Saat: ${campaign.timeStart ?? "—"}–${campaign.timeEnd ?? "—"}`,
        `Kitle: ${campaign.audience}`,
        `Metin: ${campaign.adCopy}`,
        `Gerekçe: ${campaign.rationale}`,
      ].join("\n"),
      scheduledAt: null,
      estimate: {
        expectedReach: null,
        confidence: "low",
        assumptions: ["İç kampanya; platform reach bilinmiyor", "Satış garantisi yok"],
      },
    })
  );

  const social = generateSocial(snap, "Instagram");
  if (!c.instagram) limitations.push("Instagram bağlı değil — yayın yapılamaz, yalnızca metin taslağı.");
  items.push(
    item({
      channel: "instagram_post",
      title: social.title,
      body: social.body,
      hashtags: extractHashtags(social.body),
      status: c.instagram ? "draft" : "not_configured",
      scheduledAt: suggestScheduleIso(18),
      estimate: {
        expectedReach: null,
        confidence: "none",
        assumptions: ["Etkileşim tahmini platform insights olmadan verilmez"],
      },
    })
  );

  const story = generateStory(snap);
  items.push(
    item({
      channel: "instagram_reels",
      title: story.title,
      body: story.body,
      status: c.instagram ? "draft" : "not_configured",
      scheduledAt: suggestScheduleIso(20),
      estimate: {
        expectedReach: null,
        confidence: "none",
        assumptions: ["Reels performansı yayın sonrası ölçülür"],
      },
    })
  );

  items.push(
    item({
      channel: "meta_ads",
      title: `Meta Ads taslağı — ${goal}`,
      body: [
        `Hedef: ${goal}`,
        `Bölge önerisi: ${snap.district}, ${snap.city}`,
        "Günlük bütçe: yönetici onayı ile belirlenecek (otomatik harcama yok).",
        "Hedef kitle: yerel ilgi + işletme kategorisi (kesin segment platform API ile netleşir).",
      ].join("\n"),
      status: c.metaAds ? "draft" : "not_configured",
      estimate: {
        expectedReach: null,
        confidence: "none",
        assumptions: ["Spend/ROI harcama senkronu olmadan hesaplanmaz"],
      },
    })
  );
  if (!c.metaAds) limitations.push("Meta Ads bağlı değil — reklam oluşturma NOT_CONFIGURED.");

  items.push(
    item({
      channel: "google_ads",
      title: `Google Ads arama taslağı — ${goal}`,
      body: [
        `Anahtar kelime adayları: ${snap.category}, ${snap.district}, ${snap.name}`,
        "Yerel hedefleme: işletme şehri/ilçesi",
        "Dönüşüm takibi: bağlantı + etiket kurulumu sonrası",
      ].join("\n"),
      status: c.googleAds ? "draft" : "not_configured",
      estimate: {
        expectedReach: null,
        confidence: "none",
        assumptions: ["Google Ads API / developer token üretim şartı ayrıdır"],
      },
    })
  );
  if (!c.googleAds) limitations.push("Google Ads bağlı değil — reklam oluşturma NOT_CONFIGURED.");

  items.push(
    item({
      channel: "seo_meta",
      title: `SEO meta — ${snap.name}`,
      body: [
        `Title: ${snap.name} | ${snap.category} ${snap.district}`,
        `Description: ${(snap.description || `${snap.name} — ${snap.category}, ${snap.district} ${snap.city}`).slice(0, 155)}`,
        "Canonical / schema / sitemap: mevcut site altyapısı korunur; bu madde yalnızca öneri metnidir.",
      ].join("\n"),
      status: "draft",
      estimate: {
        expectedReach: null,
        confidence: "low",
        assumptions: ["Search Console verisi yoksa sıralama etkisi ölçülmez"],
      },
    })
  );

  const video = generateVideoScript(snap, goal);
  items.push(
    item({
      channel: "instagram_reels",
      title: video.title,
      body: video.scenes
        .map((s) => `${s.time}: ${s.visual} / VO: ${s.voiceover}`)
        .concat([`CTA: ${video.cta}`])
        .join("\n"),
      status: "draft",
      estimate: { expectedReach: null, confidence: "none", assumptions: ["Yalnızca senaryo metni"] },
    })
  );

  return {
    planId: randomUUID(),
    businessId: input.businessId,
    goal,
    mode: input.mode ?? "manual_approval",
    items,
    createdAt: new Date().toISOString(),
    sources,
    limitations: [
      ...limitations,
      "AI içerik üretir; platform yayını onay + bağlantı ister.",
      "Başarısız veya NOT_CONFIGURED madde 'yayınlandı' olarak işaretlenmez.",
    ],
  };
}

function extractHashtags(text: string): string[] {
  const m = text.match(/#[\p{L}\p{N}_]+/gu);
  return m ? Array.from(new Set(m)).slice(0, 15) : [];
}

function suggestScheduleIso(hourLocal: number): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(hourLocal, 0, 0, 0);
  return d.toISOString();
}
