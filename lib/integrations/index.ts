/**
 * FAZ 3 — Integrations public API.
 */
export type {
  ConnectionPublic,
  ConnectionStatus,
  IntegrationProvider,
  OAuthStartResult,
  ProviderCatalogItem,
} from "@/lib/integrations/types";

export { PROVIDER_CATALOG, isProviderConfigured, getCatalogItem } from "@/lib/integrations/providers";
export {
  listConnectionsPublic,
  disconnectProvider,
  upsertConnection,
} from "@/lib/integrations/connections";
export { integrationSecretConfigured } from "@/lib/integrations/crypto";
export { startMetaOAuth, handleMetaCallback, metaConfigured } from "@/lib/integrations/oauth/meta";
export { startGoogleOAuth, handleGoogleCallback, googleConfigured } from "@/lib/integrations/oauth/google";
