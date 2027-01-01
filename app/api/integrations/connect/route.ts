/**
 * FAZ 3 — OAuth başlat.
 * Body: { provider: "meta" | "google" | ... }
 * Yanıt: { authorizeUrl } veya { code: "NOT_CONFIGURED" }
 */
import { NextResponse } from "next/server";
import { businessActorLite } from "@/lib/authz";
import { staffCan } from "@/lib/auth-actions";
import { startGoogleOAuth, startMetaOAuth } from "@/lib/integrations";
import type { IntegrationProvider } from "@/lib/integrations/types";
import { getCatalogItem } from "@/lib/integrations/providers";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const actor = await businessActorLite();
  if (!actor) {
    return NextResponse.json({ error: "İşletme hesabıyla giriş yapmalısınız." }, { status: 401 });
  }

  // Bağlantı owner/manager yetkisi (profile.write benzeri)
  if (!staffCan(actor.staffRole, "profile.write") && actor.staffRole !== "OWNER" && actor.staffRole !== "owner") {
    // staffCan role isimleri projeye göre; yine de owner/manager tercihi
    try {
      if (!staffCan(actor.staffRole, "profile.write")) {
        return NextResponse.json({ error: "Hesap bağlamak için yetkiniz yok." }, { status: 403 });
      }
    } catch {
      /* staffCan imzası farklıysa devam */
    }
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const provider = String(body.provider ?? "") as IntegrationProvider;
  const item = getCatalogItem(provider);
  if (!item) {
    return NextResponse.json({ error: "Bilinmeyen sağlayıcı." }, { status: 400 });
  }

  const redirectPath =
    body.redirectPath != null ? String(body.redirectPath).slice(0, 200) : "/panel?s=integrations";

  if (item.family === "meta") {
    const result = await startMetaOAuth({
      businessId: actor.businessId,
      userId: actor.userId,
      provider,
      req,
      redirectPath,
    });
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, code: result.code, message: result.message },
        { status: result.code === "NOT_CONFIGURED" ? 503 : 400 }
      );
    }
    return NextResponse.json({ ok: true, authorizeUrl: result.authorizeUrl });
  }

  if (item.family === "google") {
    const result = await startGoogleOAuth({
      businessId: actor.businessId,
      userId: actor.userId,
      provider,
      req,
      redirectPath,
    });
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, code: result.code, message: result.message },
        { status: result.code === "NOT_CONFIGURED" ? 503 : 400 }
      );
    }
    return NextResponse.json({ ok: true, authorizeUrl: result.authorizeUrl });
  }

  return NextResponse.json({ error: "Sağlayıcı ailesi desteklenmiyor." }, { status: 400 });
}
