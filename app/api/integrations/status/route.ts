/**
 * FAZ 3 — Bağlantı durumu (token içermez).
 */
import { NextResponse } from "next/server";
import { businessActorLite } from "@/lib/authz";
import { listConnectionsPublic, PROVIDER_CATALOG } from "@/lib/integrations";
import { integrationSecretConfigured } from "@/lib/integrations/crypto";
import { googleConfigured, metaConfigured } from "@/lib/integrations";

export const dynamic = "force-dynamic";

export async function GET() {
  const actor = await businessActorLite();
  if (!actor) {
    return NextResponse.json({ error: "İşletme hesabıyla giriş yapmalısınız." }, { status: 401 });
  }

  let connections;
  try {
    connections = await listConnectionsPublic(actor.businessId);
  } catch (e) {
    // Migration henüz yoksa dürüst cevap
    return NextResponse.json({
      ok: true,
      platform: {
        metaConfigured: metaConfigured(),
        googleConfigured: googleConfigured(),
        tokenVaultConfigured: integrationSecretConfigured(),
      },
      catalog: PROVIDER_CATALOG.map((p) => ({
        provider: p.provider,
        family: p.family,
        label: p.label,
        description: p.description,
        capabilities: p.capabilities,
        configured: p.requiredEnv.every((k) => Boolean(process.env[k]?.trim())),
      })),
      connections: [],
      note: e instanceof Error ? e.message : "integration_connections tablosu yok veya erişilemiyor",
      code: "TABLE_OR_CONFIG",
    });
  }

  return NextResponse.json({
    ok: true,
    platform: {
      metaConfigured: metaConfigured(),
      googleConfigured: googleConfigured(),
      tokenVaultConfigured: integrationSecretConfigured(),
    },
    catalog: PROVIDER_CATALOG.map((p) => ({
      provider: p.provider,
      family: p.family,
      label: p.label,
      description: p.description,
      capabilities: p.capabilities,
      configured: p.requiredEnv.every((k) => Boolean(process.env[k]?.trim())),
    })),
    connections,
  });
}
