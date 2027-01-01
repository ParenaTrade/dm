/**
 * FAZ 3 — Google OAuth.
 * Client ID/Secret yoksa NOT_CONFIGURED.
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

const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO = "https://www.googleapis.com/oauth2/v3/userinfo";

export function googleConfigured(): boolean {
  return isProviderConfigured("google");
}

export async function startGoogleOAuth(input: {
  businessId: string;
  userId: string;
  provider?: IntegrationProvider;
  req?: Request;
  redirectPath?: string;
}): Promise<OAuthStartResult> {
  const provider = input.provider ?? "google";
  if (!isProviderConfigured(provider) && !googleConfigured()) {
    return {
      ok: false,
      code: "NOT_CONFIGURED",
      message: "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET tanımlı değil. Google bağlantısı aktif değil.",
    };
  }

  const item = getCatalogItem(provider) ?? getCatalogItem("google")!;
  const state = randomBytes(24).toString("hex");
  await createOAuthState({
    state,
    businessId: input.businessId,
    provider,
    userId: input.userId,
    redirectPath: input.redirectPath,
  });

  const base = appBaseUrl(input.req);
  const redirectUri = `${base}/api/integrations/callback/google`;
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
    redirect_uri: redirectUri,
    response_type: "code",
    scope: item.scopes.join(" "),
    state,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
  });

  return { ok: true, authorizeUrl: `${GOOGLE_AUTH}?${params}`, state };
}

export async function handleGoogleCallback(input: {
  code: string;
  state: string;
  req?: Request;
}): Promise<{ ok: boolean; businessId?: string; redirectPath?: string; error?: string }> {
  const { consumeOAuthState } = await import("@/lib/integrations/connections");
  const st = await consumeOAuthState(input.state);
  if (!st) return { ok: false, error: "Geçersiz veya süresi dolmuş OAuth state" };

  if (!googleConfigured()) {
    return { ok: false, error: "Google ortam değişkenleri eksik", businessId: st.businessId };
  }

  const base = appBaseUrl(input.req);
  const redirectUri = `${base}/api/integrations/callback/google`;

  const body = new URLSearchParams({
    code: input.code,
    client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
    client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });

  const tokenRes = await fetch(GOOGLE_TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as Record<string, unknown>;
  if (!tokenRes.ok || !tokenJson.access_token) {
    const msg = String(tokenJson.error_description ?? tokenJson.error ?? "Token alınamadı");
    await upsertConnection({
      businessId: st.businessId,
      provider: st.provider as IntegrationProvider,
      status: "error",
      lastError: msg.slice(0, 500),
    });
    return { ok: false, error: msg, businessId: st.businessId, redirectPath: st.redirectPath ?? undefined };
  }

  const accessToken = String(tokenJson.access_token);
  const refreshToken = tokenJson.refresh_token != null ? String(tokenJson.refresh_token) : null;
  const expiresIn = Number(tokenJson.expires_in ?? 3600) || 3600;

  let accountId: string | null = null;
  let accountName: string | null = null;
  try {
    const meRes = await fetch(GOOGLE_USERINFO, {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    const me = (await meRes.json().catch(() => ({}))) as Record<string, unknown>;
    if (me.sub) accountId = String(me.sub);
    if (me.email) accountName = String(me.email);
    else if (me.name) accountName = String(me.name);
  } catch {
    /* opsiyonel */
  }

  const provider = st.provider as IntegrationProvider;
  const connId = await upsertConnection({
    businessId: st.businessId,
    provider,
    status: "connected",
    externalAccountId: accountId,
    externalAccountName: accountName,
    scopes: (getCatalogItem(provider) ?? getCatalogItem("google")!)!.scopes,
    lastError: null,
  });

  if (connId) {
    await saveTokens({
      connectionId: connId,
      accessToken,
      refreshToken,
      expiresAt: new Date(Date.now() + expiresIn * 1000),
      tokenType: tokenJson.token_type != null ? String(tokenJson.token_type) : "Bearer",
    });
  }

  return {
    ok: true,
    businessId: st.businessId,
    redirectPath: st.redirectPath ?? "/panel?s=integrations",
  };
}
