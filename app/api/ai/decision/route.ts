/**
 * FAZ 4 — Merkezi AI Decision Engine API.
 * Mevcut /api/ai bozulmaz; yeni route.
 *
 * Bağımlılık: FAZ 2 business-memory (zorunlu mantık).
 * FAZ 3 integrations opsiyonel (yoksa bağlantı yok sayılır).
 *
 * POST { question?: string, windowDays?: number }
 */
import { NextResponse } from "next/server";
import { businessActorLite } from "@/lib/authz";
import { getBusinessData } from "@/lib/queries";
import { runDecisionEngine } from "@/lib/decision-engine";

export const dynamic = "force-dynamic";

async function loadMemory(businessId: string, data: NonNullable<Awaited<ReturnType<typeof getBusinessData>>>, windowDays: number) {
  try {
    const bm = await import("@/lib/business-memory");
    const orders = bm.mapOrdersFromBusinessData(
      ((data as { orders?: Array<Record<string, unknown>> }).orders ?? []) as Array<Record<string, unknown>>
    );
    const gp = (data as { growthProfile?: {
      monthlyRevenueCents?: number | null;
      avgBasketCents?: number | null;
      marginPct?: number | null;
    } | null }).growthProfile ?? null;

    return bm.computeBusinessMemory({
      businessId,
      orders,
      panelMetrics: {
        pageVisits: data.metrics.pageVisits,
        campaignViews: data.metrics.campaignViews,
        qrScans: data.metrics.qrScans,
        verifiedUsage: data.metrics.verifiedUsage,
        uniqueCustomers: data.metrics.uniqueCustomers,
      },
      growthProfile: gp,
      windowDays,
    });
  } catch {
    // FAZ 2 yoksa boş memory — engine dürüst gap üretir
    const asOf = new Date().toISOString();
    return {
      revenueCents: { value: null as number | null },
      revenue7dCents: { value: null as number | null },
      revenue30dCents: { value: null as number | null },
      orderCount: { value: null as number | null },
      orders7d: { value: null as number | null },
      orders30d: { value: null as number | null },
      avgBasketCents: { value: null as number | null },
      uniqueCustomers: { value: null as number | null },
      newCustomers: { value: null as number | null },
      repeatCustomers: { value: null as number | null },
      repeatRate: { value: null as number | null },
      topProducts: [] as Array<{ name: string; quantity: number; revenueCents: number }>,
      hourHistogram: Array.from({ length: 24 }, () => 0),
      dayHistogram: Array.from({ length: 7 }, () => 0),
      netProfitCents: { value: null as number | null },
      asOf,
    };
  }
}

async function loadConnections(businessId: string) {
  try {
    const integ = await import("@/lib/integrations");
    const conns = await integ.listConnectionsPublic(businessId);
    return {
      metaConfigured: conns.some((c) =>
        ["meta", "meta_ads", "instagram", "facebook_page"].includes(c.provider) ? c.platformConfigured : false
      ),
      googleConfigured: conns.some((c) => c.provider.startsWith("google") && c.platformConfigured),
      metaConnected: conns.some(
        (c) =>
          ["meta", "meta_ads", "instagram"].includes(c.provider) && c.status === "connected"
      ),
      googleConnected: conns.some((c) => c.provider.startsWith("google") && c.status === "connected"),
    };
  } catch {
    return {
      metaConfigured: false,
      googleConfigured: false,
      metaConnected: false,
      googleConnected: false,
    };
  }
}

export async function POST(req: Request) {
  const actor = await businessActorLite();
  if (!actor) {
    return NextResponse.json({ error: "İşletme hesabıyla giriş yapmalısınız." }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const question = body.question != null ? String(body.question) : "overview";
  const windowDays = Math.min(90, Math.max(7, Number(body.windowDays ?? 30) || 30));

  const data = await getBusinessData(actor.businessId, windowDays);
  if (!data) {
    return NextResponse.json({ error: "İşletme verisi bulunamadı." }, { status: 404 });
  }

  const memory = await loadMemory(actor.businessId, data, windowDays);
  const connections = await loadConnections(actor.businessId);

  const campaigns = (data.campaigns ?? []).map((c: {
    title: string;
    status: string;
    views?: number;
    clicks?: number;
    verifiedCount?: number;
  }) => ({
    title: c.title,
    status: c.status,
    views: c.views,
    clicks: c.clicks,
    verifiedCount: c.verifiedCount,
  }));

  const result = runDecisionEngine({
    businessId: actor.businessId,
    question,
    windowDays,
    memory: {
      revenueCents: memory.revenueCents.value,
      revenue7dCents: memory.revenue7dCents.value,
      revenue30dCents: memory.revenue30dCents.value,
      orderCount: memory.orderCount.value,
      orders7d: memory.orders7d.value,
      orders30d: memory.orders30d.value,
      avgBasketCents: memory.avgBasketCents.value,
      uniqueCustomers: memory.uniqueCustomers.value,
      newCustomers: memory.newCustomers.value,
      repeatCustomers: memory.repeatCustomers.value,
      repeatRate: memory.repeatRate.value,
      topProducts: memory.topProducts,
      hourHistogram: memory.hourHistogram,
      dayHistogram: memory.dayHistogram,
      netProfitAvailable: memory.netProfitCents.value != null,
      asOf: memory.asOf,
    },
    panel: {
      pageVisits: data.metrics.pageVisits,
      campaignViews: data.metrics.campaignViews,
      qrScans: data.metrics.qrScans,
      verifiedUsage: data.metrics.verifiedUsage,
      publishedCampaigns: campaigns.filter((c) => c.status === "PUBLISHED").length,
      adRequests: Array.isArray((data as { ads?: unknown[] }).ads)
        ? (data as { ads: unknown[] }).ads.length
        : 0,
    },
    campaigns,
    connections,
  });

  return NextResponse.json(result);
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    engine: "decision-engine",
    phase: 4,
    questions: [
      "overview",
      "why_sales_down",
      "top_selling_product",
      "most_profitable_product",
      "which_campaign_brings_customers",
      "which_ad_wastes_budget",
      "which_customer_segment_lost",
      "competitor_price_change",
      "best_campaign_scenario",
      "how_to_use_ad_budget",
      "why_seo_declining",
    ],
    note: "POST { question, windowDays }. Net kâr ve reklam ROI’si veri yoksa üretilmez.",
  });
}
