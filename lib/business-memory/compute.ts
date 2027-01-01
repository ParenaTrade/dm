/**
 * FAZ 2 — Saf metrik hesaplama (DB yazmaz).
 * Girdi: sipariş satırları + opsiyonel growth profile + mevcut panel metrikleri.
 */
import type {
  AiStatsFromMemory,
  BusinessMemoryMetrics,
  MetricSource,
  MetricValue,
  OrderLite,
  ProductSaleAgg,
} from "@/lib/business-memory/types";

const COUNTED_STATUSES = new Set([
  "NEW",
  "CONFIRMED",
  "PREPARING",
  "READY",
  "COMPLETED",
]);

const COMPLETED_STATUSES = new Set(["COMPLETED", "READY"]);

function mv(
  value: number | null,
  unit: MetricValue["unit"],
  source: MetricSource,
  asOf: string,
  extra?: Partial<MetricValue>
): MetricValue {
  return { value, unit, source, asOf, ...extra };
}

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function isCounted(o: OrderLite): boolean {
  return COUNTED_STATUSES.has(String(o.status || "").toUpperCase());
}

function customerKey(o: OrderLite): string | null {
  if (o.customerId) return `id:${o.customerId}`;
  const phone = (o.customerPhone ?? "").replace(/\D/g, "");
  if (phone.length >= 7) return `ph:${phone}`;
  return null;
}

/** items jsonb → ürün adedi / ciro (best-effort). */
function aggregateProducts(orders: OrderLite[]): ProductSaleAgg[] {
  const map = new Map<string, ProductSaleAgg>();
  for (const o of orders) {
    if (!isCounted(o) || !Array.isArray(o.items)) continue;
    for (const raw of o.items as Array<Record<string, unknown>>) {
      const name = String(raw.name ?? raw.title ?? "").trim().slice(0, 120);
      if (!name) continue;
      const qty = Math.max(1, Number(raw.qty ?? raw.quantity ?? 1) || 1);
      const line =
        Number(raw.lineTotalCents ?? raw.totalCents ?? raw.priceCents ?? 0) || 0;
      const prev = map.get(name) ?? {
        name,
        quantity: 0,
        revenueCents: 0,
        source: "orders" as MetricSource,
      };
      prev.quantity += qty;
      prev.revenueCents += line > 0 ? line : 0;
      map.set(name, prev);
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.revenueCents - a.revenueCents || b.quantity - a.quantity)
    .slice(0, 20);
}

export type ComputeInput = {
  businessId: string;
  orders: OrderLite[];
  /** Mevcut getBusinessData.metrics alanları */
  panelMetrics?: {
    pageVisits?: number;
    campaignViews?: number;
    qrScans?: number;
    verifiedUsage?: number;
    uniqueCustomers?: number;
  };
  growthProfile?: {
    monthlyRevenueCents?: number | null;
    avgBasketCents?: number | null;
    marginPct?: number | null;
  } | null;
  now?: Date;
  windowDays?: number;
};

/**
 * İşletme hafızası metriklerini hesapla.
 * Maliyet / reklam harcaması yoksa net kâr null kalır.
 */
export function computeBusinessMemory(input: ComputeInput): BusinessMemoryMetrics {
  const now = input.now ?? new Date();
  const asOf = now.toISOString();
  const windowDays = input.windowDays ?? 30;
  const since = now.getTime() - windowDays * 86400000;

  const all = input.orders.filter((o) => o.createdAt && !Number.isNaN(Date.parse(o.createdAt)));
  const inWindow = all.filter((o) => Date.parse(o.createdAt) >= since && isCounted(o));
  const countedAll = all.filter(isCounted);

  const sum = (list: OrderLite[]) => list.reduce((s, o) => s + (o.totalCents || 0), 0);
  const day0 = startOfDay(now).getTime();
  const d7 = now.getTime() - 7 * 86400000;
  const d30 = now.getTime() - 30 * 86400000;

  const todayList = countedAll.filter((o) => Date.parse(o.createdAt) >= day0);
  const d7List = countedAll.filter((o) => Date.parse(o.createdAt) >= d7);
  const d30List = countedAll.filter((o) => Date.parse(o.createdAt) >= d30);
  const completed = inWindow.filter((o) => COMPLETED_STATUSES.has(String(o.status).toUpperCase()));

  const revenueWindow = sum(inWindow);
  const orderCount = inWindow.length;
  const avgBasket = orderCount > 0 ? Math.round(revenueWindow / orderCount) : null;

  // Müşteri tekrar
  const firstSeen = new Map<string, number>();
  const orderCountByCustomer = new Map<string, number>();
  for (const o of countedAll.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))) {
    const k = customerKey(o);
    if (!k) continue;
    if (!firstSeen.has(k)) firstSeen.set(k, Date.parse(o.createdAt));
    orderCountByCustomer.set(k, (orderCountByCustomer.get(k) ?? 0) + 1);
  }
  let newCustomers = 0;
  let repeatCustomers = 0;
  for (const [k, first] of firstSeen) {
    if (first >= since) newCustomers++;
    if ((orderCountByCustomer.get(k) ?? 0) >= 2) repeatCustomers++;
  }
  const unique = firstSeen.size;
  const repeatRate = unique > 0 ? repeatCustomers / unique : null;

  // Histogram
  const hourHistogram = Array.from({ length: 24 }, () => 0);
  const dayHistogram = Array.from({ length: 7 }, () => 0);
  for (const o of inWindow) {
    const d = new Date(o.createdAt);
    hourHistogram[d.getHours()] += 1;
    dayHistogram[d.getDay()] += 1;
  }
  const hasOrders = inWindow.length > 0;

  const gp = input.growthProfile;

  return {
    businessId: input.businessId,
    asOf,
    windowDays,

    revenueCents: mv(revenueWindow, "cents", "orders", asOf, {
      windowDays,
      note: "İptal/red dışı sipariş total_cents toplamı",
    }),
    orderCount: mv(orderCount, "count", "orders", asOf, { windowDays }),
    avgBasketCents: mv(avgBasket, "cents", "orders", asOf, {
      windowDays,
      note: orderCount ? undefined : "Pencerede sipariş yok",
    }),
    completedOrderCount: mv(completed.length, "count", "orders", asOf, { windowDays }),

    revenueTodayCents: mv(sum(todayList), "cents", "orders", asOf),
    revenue7dCents: mv(sum(d7List), "cents", "orders", asOf, { windowDays: 7 }),
    revenue30dCents: mv(sum(d30List), "cents", "orders", asOf, { windowDays: 30 }),
    ordersToday: mv(todayList.length, "count", "orders", asOf),
    orders7d: mv(d7List.length, "count", "orders", asOf, { windowDays: 7 }),
    orders30d: mv(d30List.length, "count", "orders", asOf, { windowDays: 30 }),

    uniqueCustomers: mv(unique, "count", "orders", asOf, { windowDays }),
    newCustomers: mv(newCustomers, "count", "orders", asOf, { windowDays }),
    repeatCustomers: mv(repeatCustomers, "count", "orders", asOf, { windowDays }),
    repeatRate: mv(repeatRate, "ratio", "orders", asOf, {
      windowDays,
      note: "En az 2 siparişi olan benzersiz müşteri oranı",
    }),

    topProducts: aggregateProducts(inWindow),

    hourHistogram,
    dayHistogram,
    histogramSource: hasOrders ? "orders" : "unavailable",
    histogramAsOf: asOf,

    profileMonthlyRevenueCents: mv(
      gp?.monthlyRevenueCents ?? null,
      "cents",
      gp?.monthlyRevenueCents != null ? "growth_profile" : "unavailable",
      asOf,
      { note: "İşletmenin elle girdiği aylık ciro; sipariş cirosu ile karıştırılmaz" }
    ),
    profileAvgBasketCents: mv(
      gp?.avgBasketCents ?? null,
      "cents",
      gp?.avgBasketCents != null ? "growth_profile" : "unavailable",
      asOf
    ),
    profileMarginPct: mv(
      gp?.marginPct ?? null,
      "percent",
      gp?.marginPct != null ? "growth_profile" : "unavailable",
      asOf,
      { note: "Elle girilen marj; net kâr hesabında kullanılmaz (doğrulanmış maliyet yok)" }
    ),

    netProfitCents: mv(null, "cents", "unavailable", asOf, {
      note:
        "Net kâr gösterilmiyor: ürün maliyeti (COGS) ve işletme giderleri sistemde doğrulanmış değil. Tahmin üretilmez.",
    }),
  };
}

/**
 * AI snapshot.stats alanlarını gerçek veriden doldur.
 * pageViews / campaignViews / QR mevcut panel metriklerinden gelir.
 */
export function toAiStats(
  memory: BusinessMemoryMetrics,
  panel?: ComputeInput["panelMetrics"]
): AiStatsFromMemory {
  const rev = memory.revenueCents.value ?? 0;
  const avg = memory.avgBasketCents.value ?? 0;
  const newC = memory.newCustomers.value ?? 0;
  const repeat = memory.repeatRate.value ?? 0;

  // Histogram: sipariş yoksa sıfır dizi (uydurma 22,26,34... YOK)
  const hour =
    memory.histogramSource === "orders" ? memory.hourHistogram : Array.from({ length: 24 }, () => 0);
  const day =
    memory.histogramSource === "orders" ? memory.dayHistogram : Array.from({ length: 7 }, () => 0);

  return {
    pageViews: panel?.pageVisits ?? 0,
    campaignViews: panel?.campaignViews ?? 0,
    qrGenerated: panel?.qrScans ?? 0,
    qrRedeemed: panel?.verifiedUsage ?? 0,
    transactionCount: memory.orderCount.value ?? panel?.verifiedUsage ?? 0,
    revenueCents: rev,
    avgBasketCents: avg,
    newCustomers: newC,
    repeatRate: repeat,
    hourHistogram: hour,
    dayHistogram: day,
    _meta: {
      revenueSource: memory.revenueCents.source,
      revenueAsOf: memory.revenueCents.asOf,
      avgBasketSource: memory.avgBasketCents.source,
      histogramSource: memory.histogramSource,
      netProfitAvailable: memory.netProfitCents.value != null,
    },
  };
}

/** getBusinessData.orders satırını OrderLite'a map. */
export function mapOrdersFromBusinessData(
  orders: Array<Record<string, unknown>>
): OrderLite[] {
  return orders.map((o) => ({
    id: String(o.id ?? ""),
    status: String(o.status ?? ""),
    totalCents: Number(o.totalCents ?? o.total_cents ?? 0) || 0,
    subtotalCents: o.subtotalCents != null ? Number(o.subtotalCents) : o.subtotal_cents != null ? Number(o.subtotal_cents) : undefined,
    discountCents: o.discountCents != null ? Number(o.discountCents) : undefined,
    customerId: (o.customerId ?? o.customer_id ?? null) as string | null,
    customerPhone: (o.customerPhone ?? o.customer_phone ?? null) as string | null,
    source: (o.source ?? null) as string | null,
    deliveryType: (o.deliveryType ?? o.delivery_type ?? null) as string | null,
    createdAt: String(o.createdAt ?? o.created_at ?? ""),
    items: o.items,
  }));
}
