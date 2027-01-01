# FAZ 2 — `app/api/ai/route.ts` yaması

Amaç: `revenueCents: 0`, `avgBasketCents: 0`, `repeatRate: 0` ve uydurma histogramları kaldırıp gerçek sipariş verisine bağlamak.

## 1) Import ekle

Dosyanın üstüne:

```ts
import {
  computeBusinessMemory,
  mapOrdersFromBusinessData,
  toAiStats,
} from "@/lib/business-memory";
```

## 2) `buildSnapshot` fonksiyonunu değiştir

Mevcut `buildSnapshot` içindeki `stats: { ... }` bloğunu şununla değiştirin:

```ts
function buildSnapshot(data: NonNullable<Awaited<ReturnType<typeof getBusinessData>>>): BusinessSnapshot {
  const orders = mapOrdersFromBusinessData(
    ((data as { orders?: Array<Record<string, unknown>> }).orders ?? []) as Array<Record<string, unknown>>
  );

  const gp = (data as { growthProfile?: {
    monthlyRevenueCents?: number | null;
    avgBasketCents?: number | null;
    marginPct?: number | null;
  } | null }).growthProfile ?? null;

  const memory = computeBusinessMemory({
    businessId: (data.biz as { id?: string }).id ?? "",
    orders,
    panelMetrics: {
      pageVisits: data.metrics.pageVisits,
      campaignViews: data.metrics.campaignViews,
      qrScans: data.metrics.qrScans,
      verifiedUsage: data.metrics.verifiedUsage,
      uniqueCustomers: data.metrics.uniqueCustomers,
    },
    growthProfile: gp,
    windowDays: data.rangeDays ?? 14,
  });

  const stats = toAiStats(memory, {
    pageVisits: data.metrics.pageVisits,
    campaignViews: data.metrics.campaignViews,
    qrScans: data.metrics.qrScans,
    verifiedUsage: data.metrics.verifiedUsage,
  });

  // AI şablon motoru _meta bilmez; yalnızca klasik alanlar verilir.
  const { _meta: _ignored, ...aiStats } = stats;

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
    stats: aiStats,
  };
}
```

## Notlar

- `getBusinessData` zaten `orders` döndürüyor (limit 60). FAZ 2 bunu kullanır.
- Sipariş yoksa ciro 0 ve histogram sıfırdır; uydurma gün/saat dizisi **üretilmez**.
- Net kâr AI metnine eklenmez (veri yok).
- Growth profile aylık cirosu sipariş cirosu ile **karıştırılmaz**; ayrı kaynaktır.

## Geri alma

`buildSnapshot` eski haline döndürülür; `lib/business-memory` klasörü silinebilir.
