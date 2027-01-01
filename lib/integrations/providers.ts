/**
 * FAZ 3 — Sağlayıcı kataloğu ve ortam yapılandırma kontrolü.
 * Client id/secret yoksa özellik NOT_CONFIGURED; asla "bağlı" gösterilmez.
 */
import type { IntegrationProvider, ProviderCatalogItem } from "@/lib/integrations/types";

export const PROVIDER_CATALOG: ProviderCatalogItem[] = [
  {
    provider: "meta",
    family: "meta",
    label: "Meta (Facebook Login)",
    description: "Instagram, Facebook Sayfa ve Meta Ads için temel OAuth girişi",
    requiredEnv: ["META_APP_ID", "META_APP_SECRET"],
    scopes: [
      "pages_show_list",
      "pages_read_engagement",
      "pages_manage_posts",
      "instagram_basic",
      "instagram_content_publish",
      "ads_read",
      "ads_management",
      "business_management",
    ],
    capabilities: ["oauth", "pages", "instagram", "ads"],
  },
  {
    provider: "instagram",
    family: "meta",
    label: "Instagram Business / Creator",
    description: "Gönderi, Reels, içerik performansı (Meta OAuth sonrası)",
    requiredEnv: ["META_APP_ID", "META_APP_SECRET"],
    scopes: ["instagram_basic", "instagram_content_publish", "pages_show_list"],
    capabilities: ["publish_post", "publish_reels", "insights", "history"],
  },
  {
    provider: "facebook_page",
    family: "meta",
    label: "Facebook Sayfa",
    description: "Sayfa içerik yönetimi ve yayın performansı",
    requiredEnv: ["META_APP_ID", "META_APP_SECRET"],
    scopes: ["pages_show_list", "pages_manage_posts", "pages_read_engagement"],
    capabilities: ["publish_post", "insights"],
  },
  {
    provider: "meta_ads",
    family: "meta",
    label: "Meta Ads",
    description: "Reklam hesabı, kampanya, set, bütçe — harcama işletme hesabından",
    requiredEnv: ["META_APP_ID", "META_APP_SECRET"],
    scopes: ["ads_read", "ads_management", "business_management"],
    capabilities: ["list_campaigns", "create_campaign_draft", "insights", "budget"],
  },
  {
    provider: "google",
    family: "google",
    label: "Google OAuth",
    description: "Google servisleri için temel OAuth girişi",
    requiredEnv: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    scopes: [
      "openid",
      "email",
      "https://www.googleapis.com/auth/adwords",
      "https://www.googleapis.com/auth/analytics.readonly",
      "https://www.googleapis.com/auth/webmasters.readonly",
      "https://www.googleapis.com/auth/business.manage",
    ],
    capabilities: ["oauth"],
  },
  {
    provider: "google_ads",
    family: "google",
    label: "Google Ads",
    description: "Arama reklamları, anahtar kelime, dönüşüm — harcama işletme hesabından",
    requiredEnv: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    scopes: ["https://www.googleapis.com/auth/adwords"],
    capabilities: ["list_campaigns", "keywords", "insights"],
  },
  {
    provider: "google_analytics",
    family: "google",
    label: "Google Analytics",
    description: "Trafik ve dönüşüm metrikleri (okuma)",
    requiredEnv: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    scopes: ["https://www.googleapis.com/auth/analytics.readonly"],
    capabilities: ["readonly_metrics"],
  },
  {
    provider: "google_search_console",
    family: "google",
    label: "Google Search Console",
    description: "Sorgu, sayfa, indeks durumu (okuma)",
    requiredEnv: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    scopes: ["https://www.googleapis.com/auth/webmasters.readonly"],
    capabilities: ["readonly_search"],
  },
  {
    provider: "google_business_profile",
    family: "google",
    label: "Google Business Profile",
    description: "İşletme profili, yorumlar, yerel görünürlük",
    requiredEnv: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    scopes: ["https://www.googleapis.com/auth/business.manage"],
    capabilities: ["profile", "reviews_read"],
  },
];

export function getCatalogItem(provider: IntegrationProvider): ProviderCatalogItem | undefined {
  return PROVIDER_CATALOG.find((p) => p.provider === provider);
}

export function envPresent(keys: string[]): boolean {
  return keys.every((k) => Boolean(process.env[k]?.trim()));
}

export function isProviderConfigured(provider: IntegrationProvider): boolean {
  const item = getCatalogItem(provider);
  if (!item) return false;
  return envPresent(item.requiredEnv);
}

export function appBaseUrl(req?: Request): string {
  if (process.env.NEXT_PUBLIC_APP_URL?.trim()) return process.env.NEXT_PUBLIC_APP_URL.trim().replace(/\/$/, "");
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL.replace(/\/$/, "")}`;
  if (req) {
    const u = new URL(req.url);
    return `${u.protocol}//${u.host}`;
  }
  return "http://localhost:3000";
}
