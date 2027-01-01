/**
 * FAZ 5 — Plan ve yayın log özeti.
 */
import { NextResponse } from "next/server";
import { businessActorLite } from "@/lib/authz";
import { getPlan, listRecentPlans } from "@/lib/marketing-automation";
import { serviceDb } from "@/lib/serviceDb";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const actor = await businessActorLite();
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 });

  const url = new URL(req.url);
  const planId = url.searchParams.get("planId");

  if (planId) {
    const plan = await getPlan(planId, actor.businessId);
    if (!plan) return NextResponse.json({ error: "Plan yok" }, { status: 404 });
    return NextResponse.json({ ok: true, plan });
  }

  let logs: unknown[] = [];
  try {
    const db = serviceDb();
    const { data } = await db
      .from("marketing_publish_logs")
      .select("id, channel, status, platform_post_id, error_message, created_at")
      .eq("business_id", actor.businessId)
      .order("created_at", { ascending: false })
      .limit(30);
    logs = data ?? [];
  } catch {
    logs = [];
  }

  const plans = await listRecentPlans(actor.businessId, 15);
  return NextResponse.json({ ok: true, plans, logs });
}
