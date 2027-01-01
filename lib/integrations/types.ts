/**
 * FAZ 3 — Entegrasyon tipleri.
 * Client'a asla access_token / refresh_token dönülmez.
 */

export type IntegrationProvider =
  | "meta"
  | "instagram"
  | "facebook_page"
  | "meta_ads"
  | "google"
  | "google_ads"
  | "google_analytics"
  | "google_search_console"
  | "google_business_profile";

export type ConnectionStatus =
  | "pending"
  | "connected"
  | "expired"
  | "revoked"
  | "error"
  | "not_configured";

/** Client-safe bağlantı özeti */
export type ConnectionPublic = {
  id: string;
  businessId: string;
  provider: IntegrationProvider;
  status: ConnectionStatus;
  externalAccountId: string | null;
  externalAccountName: string | null;
  scopes: string[];
  connectedAt: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
  /** Ortamda client id/secret yoksa true */
  platformConfigured: boolean;
  capabilities: string[];
};

export type ProviderCatalogItem = {
  provider: IntegrationProvider;
  family: "meta" | "google";
  label: string;
  description: string;
  requiredEnv: string[];
  scopes: string[];
  capabilities: string[];
};

export type OAuthStartResult =
  | { ok: true; authorizeUrl: string; state: string }
  | { ok: false; code: "NOT_CONFIGURED" | "UNAUTHORIZED" | "ERROR"; message: string };
