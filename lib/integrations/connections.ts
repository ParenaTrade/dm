/**
 * FAZ 3 — Bağlantı CRUD (token client'a çıkmaz).
 */
import "server-only";
import { serviceDb } from "@/lib/serviceDb";
import { encryptSecret, integrationSecretConfigured } from "@/lib/integrations/crypto";
import {
  getCatalogItem,
  isProviderConfigured,
  PROVIDER_CATALOG,
} from "@/lib/integrations/providers";
import type {
  ConnectionPublic,
  ConnectionStatus,
  IntegrationProvider,
} from "@/lib/integrations/types";

function mapRow(r: Record<string, unknown>): ConnectionPublic {
  const provider = String(r.provider) as IntegrationProvider;
  const item = getCatalogItem(provider);
  return {
    id: String(r.id),
    businessId: String(r.business_id),
    provider,
    status: String(r.status) as ConnectionStatus,
    externalAccountId: r.external_account_id != null ? String(r.external_account_id) : null,
    externalAccountName: r.external_account_name != null ? String(r.external_account_name) : null,
    scopes: Array.isArray(r.scopes) ? (r.scopes as string[]) : [],
    connectedAt: r.connected_at != null ? String(r.connected_at) : null,
    lastSyncAt: r.last_sync_at != null ? String(r.last_sync_at) : null,
    lastError: r.last_error != null ? String(r.last_error) : null,
    platformConfigured: isProviderConfigured(provider),
    capabilities: item?.capabilities ?? [],
  };
}

/** İşletme bağlantı özeti — token yok. */
export async function listConnectionsPublic(businessId: string): Promise<ConnectionPublic[]> {
  const db = serviceDb();
  const { data } = await db
    .from("integration_connections")
    .select(
      "id, business_id, provider, status, external_account_id, external_account_name, scopes, connected_at, last_sync_at, last_error"
    )
    .eq("business_id", businessId);

  const byProvider = new Map<string, ConnectionPublic>();
  for (const r of data ?? []) {
    const m = mapRow(r as Record<string, unknown>);
    byProvider.set(m.provider, m);
  }

  // Katalogdaki her sağlayıcı için satır yoksa not_configured / placeholder
  const out: ConnectionPublic[] = [];
  for (const item of PROVIDER_CATALOG) {
    const existing = byProvider.get(item.provider);
    if (existing) {
      out.push(existing);
      continue;
    }
    out.push({
      id: "",
      businessId,
      provider: item.provider,
      status: isProviderConfigured(item.provider) ? "pending" : "not_configured",
      externalAccountId: null,
      externalAccountName: null,
      scopes: [],
      connectedAt: null,
      lastSyncAt: null,
      lastError: isProviderConfigured(item.provider)
        ? null
        : `Ortam değişkenleri eksik: ${item.requiredEnv.join(", ")}`,
      platformConfigured: isProviderConfigured(item.provider),
      capabilities: item.capabilities,
    });
  }
  return out;
}

export async function upsertConnection(input: {
  businessId: string;
  provider: IntegrationProvider;
  status: ConnectionStatus;
  externalAccountId?: string | null;
  externalAccountName?: string | null;
  scopes?: string[];
  lastError?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<string | null> {
  const db = serviceDb();
  const row = {
    business_id: input.businessId,
    provider: input.provider,
    status: input.status,
    external_account_id: input.externalAccountId ?? null,
    external_account_name: input.externalAccountName ?? null,
    scopes: input.scopes ?? [],
    last_error: input.lastError ?? null,
    metadata: input.metadata ?? {},
    connected_at: input.status === "connected" ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await db
    .from("integration_connections")
    .upsert(row, { onConflict: "business_id,provider" })
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("[integrations] upsert connection:", error.message);
    return null;
  }
  return data?.id ? String(data.id) : null;
}

export async function saveTokens(input: {
  connectionId: string;
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: Date | null;
  tokenType?: string;
}): Promise<boolean> {
  if (!integrationSecretConfigured()) {
    console.error("[integrations] token secret yok — kayıt atlandı");
    return false;
  }
  const db = serviceDb();
  const { error } = await db.from("integration_tokens").upsert(
    {
      connection_id: input.connectionId,
      access_token_enc: encryptSecret(input.accessToken),
      refresh_token_enc: input.refreshToken ? encryptSecret(input.refreshToken) : null,
      expires_at: input.expiresAt ? input.expiresAt.toISOString() : null,
      token_type: input.tokenType ?? "Bearer",
      updated_at: new Date().toISOString(),
    },
    { onConflict: "connection_id" }
  );
  if (error) {
    console.error("[integrations] save tokens:", error.message);
    return false;
  }
  return true;
}

export async function disconnectProvider(
  businessId: string,
  provider: IntegrationProvider
): Promise<boolean> {
  const db = serviceDb();
  const { data: conn } = await db
    .from("integration_connections")
    .select("id")
    .eq("business_id", businessId)
    .eq("provider", provider)
    .maybeSingle();

  if (!conn?.id) return true;

  await db.from("integration_tokens").delete().eq("connection_id", conn.id);
  const { error } = await db
    .from("integration_connections")
    .update({
      status: "revoked",
      last_error: null,
      external_account_id: null,
      external_account_name: null,
      scopes: [],
      connected_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", conn.id);

  return !error;
}

export async function createOAuthState(input: {
  state: string;
  businessId: string;
  provider: string;
  userId: string;
  redirectPath?: string;
}): Promise<void> {
  const db = serviceDb();
  await db.from("integration_oauth_states").insert({
    state: input.state,
    business_id: input.businessId,
    provider: input.provider,
    user_id: input.userId,
    redirect_path: input.redirectPath ?? "/panel?s=integrations",
    expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
  });
}

export async function consumeOAuthState(state: string): Promise<{
  businessId: string;
  provider: string;
  userId: string;
  redirectPath: string | null;
} | null> {
  const db = serviceDb();
  const { data } = await db
    .from("integration_oauth_states")
    .select("*")
    .eq("state", state)
    .maybeSingle();

  if (!data) return null;
  await db.from("integration_oauth_states").delete().eq("state", state);

  if (new Date(String(data.expires_at)).getTime() < Date.now()) return null;

  return {
    businessId: String(data.business_id),
    provider: String(data.provider),
    userId: String(data.user_id),
    redirectPath: data.redirect_path != null ? String(data.redirect_path) : null,
  };
}
