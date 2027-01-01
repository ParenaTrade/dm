/**
 * FAZ 5 — Pazarlama otomasyonu tipleri.
 * Otomatik platform yayını yalnızca işletme ayarı + yönetici onayı ile.
 */

export type PublishChannel =
  | "instagram_post"
  | "instagram_reels"
  | "facebook_page"
  | "meta_ads"
  | "google_ads"
  | "internal_campaign"
  | "seo_meta";

export type PublishMode = "manual_approval" | "auto_if_approved_setting";

export type MarketingPlanStatus =
  | "draft"
  | "pending_approval"
  | "approved"
  | "rejected"
  | "publishing"
  | "published"
  | "failed"
  | "not_configured";

export type MarketingPlanItem = {
  id: string;
  channel: PublishChannel;
  title: string;
  body: string;
  hashtags?: string[];
  scheduledAt?: string | null;
  status: MarketingPlanStatus;
  platformPostId?: string | null;
  platformResult?: Record<string, unknown> | null;
  error?: string | null;
  estimate?: {
    expectedReach?: number | null;
    confidence: "none" | "low" | "medium" | "high";
    assumptions: string[];
  };
};

export type MarketingPlan = {
  planId: string;
  businessId: string;
  goal: string;
  mode: PublishMode;
  items: MarketingPlanItem[];
  createdAt: string;
  sources: string[];
  limitations: string[];
};

export type ApproveInput = {
  planId: string;
  itemId?: string; // yoksa tüm pending
  decision: "approve" | "reject";
  note?: string;
};

export type PublishAttemptResult = {
  ok: boolean;
  status: MarketingPlanStatus;
  platformPostId?: string | null;
  platformResult?: Record<string, unknown> | null;
  error?: string;
  code?: "NOT_CONFIGURED" | "NO_TOKEN" | "API_ERROR" | "REJECTED" | "OK";
};
