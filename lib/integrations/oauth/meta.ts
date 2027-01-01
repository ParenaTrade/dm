/**
 * FAZ 3 — Meta (Facebook) OAuth.
 * App ID/Secret yoksa NOT_CONFIGURED.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import {
  createOAuthState,
  saveTokens,
  upsertConnection,
} from "@/lib/integrations/connections";
import {
  appBaseUrl,
  getCatalogItem,
  isProviderConfigured,
} from "@/lib/integrations/providers";
import type { IntegrationProvider, OAuthStartResult } from "@/lib/integrations/types";

const META_AUTH = "https://www.facebook.com/v21.0/dialog/oauth";
const META_TOKEN = "https://graph.facebook.com/v21.0/oauth/access_token";
const META_GRAPH = "https://graph.facebook.com/v21.0";

export function metaConfigured(): boolean {
  return isProviderConfigured("meta");
}

export async function startMetaOAuth(input: {
  businessId: string;
  userId: string;
  provider?: IntegrationProvider;
  req?: Request;
  redirectPath?: string;
}): Promise<OAuthStartResult> {
  const provider = input.provider ?? "meta";
  if (!isProviderConfigured(provider) && !metaConfigured()) {
    return {
      ok: false,
      code: "NOT_CONFIGURED",
      message: "META_APP_ID / META_APP_SECRET tanımlı değil. Meta bağlantısı aktif değil.",
    };
  }

  const item = getCatalogItem(provider) ?? getCatalogItem("meta")!;
  const state = randomBytes(24).toString("hex");
  await createOAuthState({
    state,
    businessId: input.businessId,
    provider,
    userId: input.userId,
    redirectPath: input.redirectPath,
  });

  const base = appBaseUrl(input.req);
  const redirectUri = `${base}/api/integrations/callback/meta`;
  const params = new URLSearchParams({
    client_id: process.env.META_APP_ID!.trim(),
    redirect_uri: redirectUri,
    state,
    scope: item.scopes.join(","),
    response_type: "code",
  });

  return { ok: true, authorizeUrl: `${META_AUTH}?${params}`, state };
}

export async function handleMetaCallback(input: {
  code: string;
  state: string;
  req?: Request;
}): Promise<{ ok: boolean; businessId?: string; redirectPath?: string; error?: string }> {
  const { consumeOAuthState } = await import("@/lib/integrations/connections");
  const st = await consumeOAuthState(input.state);
  if (!st) return { ok: false, error: "Geçersiz veya süresi dolmuş OAuth state" };

  if (!metaConfigured()) {
    return { ok: false, error: "Meta ortam değişkenleri eksik", businessId: st.businessId };
  }

  const base = appBaseUrl(input.req);
  const redirectUri = `${base}/api/integrations/callback/meta`;

  const tokenUrl = new URL(META_TOKEN);
  tokenUrl.searchParams.set("client_id", process.env.META_APP_ID!.trim());
  tokenUrl.searchParams.set("client_secret", process.env.META_APP_SECRET!.trim());
  tokenUrl.searchParams.set("redirect_uri", redirectUri);
  tokenUrl.searchParams.set("code", input.code);

  const tokenRes = await fetch(tokenUrl.toString());
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as Record<string, unknown>;
  if (!tokenRes.ok || !tokenJson.access_token) {
    const msg = String(
      (tokenJson.error as { message?: string } | undefined)?.message ?? "Token alınamadı"
    );
    await upsertConnection({
      businessId: st.businessId,
      provider: st.provider as IntegrationProvider,
      status: "error",
      lastError: msg.slice(0, 500),
    });
    return { ok: false, error: msg, businessId: st.businessId, redirectPath: st.redirectPath ?? undefined };
  }

  const accessToken = String(tokenJson.access_token);
  const expiresIn = Number(tokenJson.expires_in ?? 0) || 0;

  // Uzun ömürlü token (mümkünse)
  let longLived = accessToken;
  let longExpires = expiresIn;
  try {
    const ll = new URL(META_TOKEN);
    ll.searchParams.set("grant_type", "fb_exchange_token");
    ll.searchParams.set("client_id", process.env.META_APP_ID!.trim());
    ll.searchParams.set("client_secret", process.env.META_APP_SECRET!.trim());
    ll.searchParams.set("fb_exchange_token", accessToken);
    const llRes = await fetch(ll.toString());
    const llJson = (await llRes.json().catch(() => ({}))) as Record<string, unknown>;
    if (llRes.ok && llJson.access_token) {
      longLived = String(llJson.access_token);
      longExpires = Number(llJson.expires_in ?? expiresIn) || expiresIn;
    }
  } catch {
    /* kısa ömürlü ile devam */
  }

  let accountId: string | null = null;
  let accountName: string | null = null;
  try {
    const meRes = await fetch(`${META_GRAPH}/me?fields=id,name&access_token=${encodeURIComponent(longLived)}`);
    const me = (await meRes.json().catch(() => ({}))) as Record<string, unknown>;
    if (me.id) {
      accountId = String(me.id);
      accountName = me.name != null ? String(me.name) : null;
    }
  } catch {
    /* isim opsiyonel */
  }

  const provider = st.provider as IntegrationProvider;
  const connId = await upsertConnection({
    businessId: st.businessId,
    provider: provider === "meta" ? "meta" : provider,
    status: "connected",
    externalAccountId: accountId,
    externalAccountName: accountName,
    scopes: (getCatalogItem(provider) ?? getCatalogItem("meta")!)!.scopes,
    lastError: null,
  });

  if (connId) {
    await saveTokens({
      connectionId: connId,
      accessToken: longLived,
      expiresAt: longExpires > 0 ? new Date(Date.now() + longExpires * 1000) : null,
    });
  }

  return {
    ok: true,
    businessId: st.businessId,
    redirectPath: st.redirectPath ?? "/panel?s=integrations",
  };
}
