/**
 * FAZ 3 — Bağlantıyı kes (token sil + status revoked).
 */
import { NextResponse } from "next/server";
import { businessActorLite } from "@/lib/authz";
import { disconnectProvider } from "@/lib/integrations";
import type { IntegrationProvider } from "@/lib/integrations/types";
import { getCatalogItem } from "@/lib/integrations/providers";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const actor = await businessActorLite();
  if (!actor) {
    return NextResponse.json({ error: "İşletme hesabıyla giriş yapmalısınız." }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const provider = String(body.provider ?? "") as IntegrationProvider;
  if (!getCatalogItem(provider)) {
    return NextResponse.json({ error: "Bilinmeyen sağlayıcı." }, { status: 400 });
  }

  const ok = await disconnectProvider(actor.businessId, provider);
  return NextResponse.json({ ok });
}
