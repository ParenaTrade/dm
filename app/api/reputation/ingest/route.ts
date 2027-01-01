/**
 * FAZ 6 — Yorum al (manuel veya ileride webhook).
 */
import { NextResponse } from "next/server";
import { businessActorLite } from "@/lib/authz";
import { staffCan } from "@/lib/auth-actions";
import { ingestAndClassify } from "@/lib/reputation";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const actor = await businessActorLite();
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 });

  // OWNER/MANAGER: profile.write veya content.approve
  if (!staffCan(actor.staffRole, "profile.write") && !staffCan(actor.staffRole, "content.approve")) {
    return NextResponse.json({ error: "Yetki yok" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const result = await ingestAndClassify({
    businessId: actor.businessId,
    source: (body.source as "manual" | "google" | "meta" | "import") ?? "manual",
    externalId: body.externalId != null ? String(body.externalId) : null,
    authorName: body.authorName != null ? String(body.authorName).slice(0, 120) : null,
    authorKey: body.authorKey != null ? String(body.authorKey).slice(0, 80) : null,
    rating: body.rating != null ? Number(body.rating) : null,
    comment: body.comment != null ? String(body.comment).slice(0, 4000) : null,
  });

  return NextResponse.json({ ok: !result.error, ...result });
}
