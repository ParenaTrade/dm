/**
 * FAZ 5 — LEVEL 2 onay / red.
 */
import { NextResponse } from "next/server";
import { businessActorLite } from "@/lib/authz";
import { staffCan } from "@/lib/auth-actions";
import { getPlan, updatePlanItems } from "@/lib/marketing-automation";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const actor = await businessActorLite();
  if (!actor) {
    return NextResponse.json({ error: "İşletme hesabıyla giriş yapmalısınız." }, { status: 401 });
  }
  if (!staffCan(actor.staffRole, "content.approve")) {
    return NextResponse.json({ error: "Onay yetkisi yok (content.approve)." }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const planId = String(body.planId ?? "");
  const decision = String(body.decision ?? "");
  const itemId = body.itemId != null ? String(body.itemId) : null;

  if (!planId || !["approve", "reject"].includes(decision)) {
    return NextResponse.json({ error: "planId ve decision (approve|reject) gerekli." }, { status: 400 });
  }

  const plan = await getPlan(planId, actor.businessId);
  if (!plan) {
    return NextResponse.json({ error: "Plan bulunamadı. Migration uygulanmış mı?" }, { status: 404 });
  }

  const items = plan.items.map((it) => {
    if (itemId && it.id !== itemId) return it;
    if (it.status === "not_configured") return it;
    if (decision === "reject") return { ...it, status: "rejected" as const };
    if (it.status === "pending_approval" || it.status === "draft") {
      return { ...it, status: "approved" as const };
    }
    return it;
  });

  await updatePlanItems(
    planId,
    actor.businessId,
    items,
    decision === "approve" ? "approved" : "rejected"
  );

  let jobsQueued = 0;
  if (decision === "approve") {
    try {
      const automation = await import("@/lib/automation");
      for (const it of items) {
        if (it.status !== "approved") continue;
        const job = await automation.enqueueAutomationJob({
          businessId: actor.businessId,
          jobType: "marketing.publish",
          priority: 40,
          payload: {
            planId,
            itemId: it.id,
            channel: it.channel,
            approvedBy: actor.userId,
            businessId: actor.businessId,
          },
          idempotencyKey: `marketing.publish:${planId}:${it.id}`,
        });
        if (job) jobsQueued++;
      }
    } catch {
      /* FAZ 1 yok */
    }
  }

  return NextResponse.json({
    ok: true,
    planId,
    decision,
    jobsQueued,
    items: items.map((i) => ({ id: i.id, channel: i.channel, status: i.status })),
  });
}
