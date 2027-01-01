/**
 * FAZ 5 — Onaylı maddeyi yayınla (manuel tetik veya worker).
 * NOT_CONFIGURED / başarısız asla published sayılmaz.
 */
import { NextResponse } from "next/server";
import { businessActorLite } from "@/lib/authz";
import { staffCan } from "@/lib/auth-actions";
import { attemptPublish, getPlan, updatePlanItems } from "@/lib/marketing-automation";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const actor = await businessActorLite();
  if (!actor) return NextResponse.json({ error: "İşletme hesabıyla giriş yapmalısınız." }, { status: 401 });
  if (!staffCan(actor.staffRole, "content.approve")) {
    return NextResponse.json({ error: "Yayın yetkisi yok." }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const planId = String(body.planId ?? "");
  const itemId = String(body.itemId ?? "");
  if (!planId || !itemId) {
    return NextResponse.json({ error: "planId ve itemId gerekli." }, { status: 400 });
  }

  const plan = await getPlan(planId, actor.businessId);
  if (!plan) return NextResponse.json({ error: "Plan yok." }, { status: 404 });

  const item = plan.items.find((i) => i.id === itemId);
  if (!item) return NextResponse.json({ error: "Madde yok." }, { status: 404 });

  const result = await attemptPublish({
    businessId: actor.businessId,
    planId,
    item: { ...item, status: item.status === "approved" ? "approved" : item.status },
    approvedBy: actor.userId,
  });

  const items = plan.items.map((i) =>
    i.id === itemId
      ? {
          ...i,
          status: result.status,
          platformPostId: result.platformPostId ?? i.platformPostId,
          platformResult: result.platformResult ?? i.platformResult,
          error: result.error ?? null,
        }
      : i
  );
  await updatePlanItems(planId, actor.businessId, items);

  return NextResponse.json({
    ok: result.ok,
    result,
    note: result.ok
      ? "Yayın kaydı oluşturuldu."
      : "Yayın başarılı işaretlenmedi (dürüst sonuç).",
  });
}
