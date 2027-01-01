/**
 * FAZ 5 — Pazarlama planı oluştur (taslak).
 */
import { NextResponse } from "next/server";
import { businessActorLite } from "@/lib/authz";
import { staffCan } from "@/lib/auth-actions";
import { getBusinessData } from "@/lib/queries";
import type { BusinessSnapshot } from "@/lib/ai";
import { buildMarketingAutomationPlan, savePlan } from "@/lib/marketing-automation";

export const dynamic = "force-dynamic";

async function snapshotFromData(
  data: NonNullable<Awaited<ReturnType<typeof getBusinessData>>>
): Promise<BusinessSnapshot> {
  let revenueCents = 0;
  let avgBasketCents = 0;
  let hourHistogram = Array.from({ length: 24 }, () => 0);
  let dayHistogram = Array.from({ length: 7 }, () => 0);
  let repeatRate = 0;

  try {
    const bm = await import("@/lib/business-memory");
    const orders = bm.mapOrdersFromBusinessData(
      ((data as { orders?: Array<Record<string, unknown>> }).orders ?? []) as Array<
        Record<string, unknown>
      >
    );
    const memory = bm.computeBusinessMemory({
      businessId: (data.biz as { id?: string }).id ?? "",
      orders,
      panelMetrics: {
        pageVisits: data.metrics.pageVisits,
        campaignViews: data.metrics.campaignViews,
        qrScans: data.metrics.qrScans,
        verifiedUsage: data.metrics.verifiedUsage,
      },
      windowDays: data.rangeDays ?? 14,
    });
    const stats = bm.toAiStats(memory, {
      pageVisits: data.metrics.pageVisits,
      campaignViews: data.metrics.campaignViews,
      qrScans: data.metrics.qrScans,
      verifiedUsage: data.metrics.verifiedUsage,
    });
    revenueCents = stats.revenueCents;
    avgBasketCents = stats.avgBasketCents;
    hourHistogram = stats.hourHistogram;
    dayHistogram = stats.dayHistogram;
    repeatRate = stats.repeatRate;
  } catch {
    /* FAZ 2 yok — sıfır metrik */
  }

  return {
    name: data.biz.name,
    sectorKey: (data.biz.sectorKey as BusinessSnapshot["sectorKey"]) ?? "magaza",
    category: data.biz.category,
    district: data.biz.district,
    city: data.biz.city,
    description: data.biz.description,
    rating: data.biz.rating,
    reviewCount: data.biz.reviewCount,
    products: data.products.map((p) => ({
      name: p.name,
      priceCents: p.priceCents,
      discountPriceCents: p.discountPriceCents ?? null,
    })),
    services: data.services.map((s) => ({ name: s.name, priceCents: s.priceCents })),
    campaigns: data.campaigns.map((c) => ({
      title: c.title,
      type: c.type,
      discountPercent: c.discountPercent,
      discountAmountCents: c.discountAmountCents,
    })),
    stats: {
      pageViews: data.metrics.pageVisits,
      campaignViews: data.metrics.campaignViews,
      qrGenerated: data.metrics.qrScans,
      qrRedeemed: data.metrics.verifiedUsage,
      transactionCount: data.metrics.verifiedUsage,
      revenueCents,
      avgBasketCents,
      newCustomers: data.metrics.uniqueCustomers,
      repeatRate,
      hourHistogram,
      dayHistogram,
    },
  };
}

async function connectionFlags(businessId: string) {
  try {
    const integ = await import("@/lib/integrations");
    const list = await integ.listConnectionsPublic(businessId);
    return {
      instagram: list.some(
        (c) => ["instagram", "meta"].includes(c.provider) && c.status === "connected"
      ),
      facebook: list.some(
        (c) => ["facebook_page", "meta"].includes(c.provider) && c.status === "connected"
      ),
      metaAds: list.some(
        (c) => ["meta_ads", "meta"].includes(c.provider) && c.status === "connected"
      ),
      googleAds: list.some(
        (c) => ["google_ads", "google"].includes(c.provider) && c.status === "connected"
      ),
    };
  } catch {
    return { instagram: false, facebook: false, metaAds: false, googleAds: false };
  }
}

export async function POST(req: Request) {
  const actor = await businessActorLite();
  if (!actor) {
    return NextResponse.json({ error: "İşletme hesabıyla giriş yapmalısınız." }, { status: 401 });
  }
  if (!staffCan(actor.staffRole, "campaign.write")) {
    return NextResponse.json({ error: "Pazarlama planı için yetkiniz yok." }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const goal = String(body.goal ?? "görünürlük").slice(0, 120);

  const data = await getBusinessData(actor.businessId, 30);
  if (!data) return NextResponse.json({ error: "İşletme verisi yok." }, { status: 404 });

  const snapshot = await snapshotFromData(data);
  const connections = await connectionFlags(actor.businessId);
  const plan = buildMarketingAutomationPlan({
    businessId: actor.businessId,
    snapshot,
    goal,
    mode: body.mode === "auto_if_approved_setting" ? "auto_if_approved_setting" : "manual_approval",
    connections,
  });

  plan.items = plan.items.map((it) =>
    it.status === "draft" ? { ...it, status: "pending_approval" } : it
  );

  const saved = await savePlan(plan, actor.userId);

  return NextResponse.json({
    ok: true,
    plan: { ...plan, planId: saved ?? plan.planId },
    persisted: Boolean(saved),
    note: saved
      ? "Plan kaydedildi. Yayın için /api/marketing/approve."
      : "Plan yanıtta; DB migration yoksa kalıcı kayıt oluşmadı.",
  });
}
