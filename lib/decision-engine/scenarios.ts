import type { DecisionEngineInput, DecisionScenario } from "@/lib/decision-engine/types";

/**
 * Senaryolar: beklenen ciro ancak mevcut tempo * makul çarpan ile
 * "illustrative" işaretlenir; garanti yoktur. Maliyet yoksa gross profit null.
 */
export function buildScenarios(input: DecisionEngineInput): DecisionScenario[] {
  const m = input.memory;
  const days = input.windowDays ?? 30;
  const baseOrders = m.orders30d ?? m.orderCount ?? 0;
  const baseRev = m.revenue30dCents ?? m.revenueCents ?? 0;
  const avg = m.avgBasketCents;
  const scenarios: DecisionScenario[] = [];

  // Senaryo A: Mevcut tempo (baseline)
  scenarios.push({
    id: "baseline",
    title: "Mevcut tempo (baseline)",
    description: "Son dönem sipariş temposunun aynı kalması varsayımı — projeksiyon değil, referans çizgisi.",
    expert: "business_intelligence",
    estimate: {
      expectedRevenueCents: baseRev > 0 ? baseRev : null,
      expectedOrderCount: baseOrders > 0 ? baseOrders : null,
      estimatedCostCents: null,
      estimatedGrossProfitCents: null,
      suggestedAdBudgetCents: null,
      risk: "low",
      confidence: baseOrders > 0 ? "medium" : "none",
      assumptions: [
        `Veri dönemi: son ${days} gün`,
        "Sipariş status filtresi: NEW…COMPLETED (iptal/red hariç)",
        "Maliyet verisi yok → brüt kâr hesaplanmadı",
      ],
      dataPeriodDays: days,
      notes: ["Bu senaryo satış garantisi değildir."],
    },
    suggestedActions: ["Mevcut kampanya ve operasyon düzenini koruyun", "Metrikleri haftalık izleyin"],
  });

  // Senaryo B: Yoğun saat kampanyası (operasyon sinyali varsa)
  const hours = m.hourHistogram ?? [];
  const hourSum = hours.reduce((a, b) => a + b, 0);
  if (hourSum > 0 && baseOrders >= 3) {
    const peak = hours.indexOf(Math.max(...hours));
    scenarios.push({
      id: "peak_hour_campaign",
      title: `Yoğun saat odaklı kampanya (~${String(peak).padStart(2, "0")}:00)`,
      description:
        "Sipariş histogramındaki yoğun saate hizalı, mevcut kampanya formu ile indirim denemesi. Etki varsayımsaldır.",
      expert: "marketing",
      estimate: {
        // +10% illustrative — açıkça varsayım
        expectedRevenueCents: baseRev > 0 ? Math.round(baseRev * 1.1) : null,
        expectedOrderCount: baseOrders > 0 ? Math.round(baseOrders * 1.1) : null,
        estimatedCostCents: null,
        estimatedGrossProfitCents: null,
        suggestedAdBudgetCents: null,
        risk: "medium",
        confidence: "low",
        assumptions: [
          "Yoğun saatte %10 ek sipariş varsayımı (kanıtlanmamış; senaryo karşılaştırması için)",
          "Stok ve personel kapasitesi yeterli varsayıldı",
          "Reklam harcaması dahil edilmedi",
        ],
        dataPeriodDays: days,
        notes: [
          "Beklenen ciro illustrative çarpandır; kesin sonuç olarak sunulmaz.",
          avg != null ? `Referans sepet: ${(avg / 100).toLocaleString("tr-TR")} TL` : "Sepet ortalaması yok",
        ],
      },
      suggestedActions: [
        "Panelden DRAFT kampanya oluşturun (otomatik yayın yok)",
        `Saat aralığını ~${String(peak).padStart(2, "0")}:00 civarına ayarlayın`,
        "Yönetici onayı sonrası PUBLISHED",
      ],
    });
  }

  // Senaryo C: Tekrar müşteri (repeat rate varsa)
  if (m.repeatRate != null && m.repeatRate > 0 && baseOrders >= 3) {
    scenarios.push({
      id: "loyalty_push",
      title: "Tekrar müşteri / sadakat vurgusu",
      description: "Mevcut tekrar oranını korumaya yönelik iletişim; yeni reklam bütçesi zorunlu değil.",
      expert: "customer",
      estimate: {
        expectedRevenueCents: baseRev > 0 ? Math.round(baseRev * 1.05) : null,
        expectedOrderCount: baseOrders > 0 ? Math.round(baseOrders * 1.05) : null,
        estimatedCostCents: null,
        estimatedGrossProfitCents: null,
        suggestedAdBudgetCents: 0,
        risk: "low",
        confidence: "low",
        assumptions: [
          "Tekrar siparişte +%5 illustrative etki",
          "Ek reklam bütçesi 0 varsayıldı",
        ],
        dataPeriodDays: days,
        notes: ["Illustrative; A/B ölçümü olmadan kesinleştirilmez."],
      },
      suggestedActions: [
        "RETURN/FIRST tip kampanya taslağı",
        "Lead broadcast yalnızca marketing_consent=true",
      ],
    });
  }

  // Reklam senaryosu — bağlantı yoksa üretme (dürüst)
  if (input.connections?.metaConnected || input.connections?.googleConnected) {
    scenarios.push({
      id: "paid_boost_careful",
      title: "Düşük bütçeli reklam denemesi (bağlantı var)",
      description: "Hesap bağlı; yine de harcama senkronu olmadan ROI iddia edilmez.",
      expert: "advertising",
      estimate: {
        expectedRevenueCents: null,
        expectedOrderCount: null,
        estimatedCostCents: null,
        estimatedGrossProfitCents: null,
        suggestedAdBudgetCents: null,
        risk: "high",
        confidence: "none",
        assumptions: ["Platform spend verisi henüz senkron değil"],
        dataPeriodDays: days,
        notes: ["Beklenen ciro bilinçli olarak null bırakıldı."],
      },
      suggestedActions: [
        "FAZ 5 reklam job’ları ile draft oluşturun",
        "Yönetici onayı olmadan bütçe harcamayın",
      ],
    });
  }

  return scenarios;
}

export function pickRecommended(scenarios: DecisionScenario[]): string | null {
  // confidence none olanları ele; low risk + low/medium confidence tercih
  const ranked = scenarios
    .filter((s) => s.estimate.confidence !== "none")
    .sort((a, b) => {
      const confScore = { high: 3, medium: 2, low: 1, none: 0 };
      const riskScore = { low: 3, medium: 2, high: 1, unknown: 0 };
      const sa =
        confScore[a.estimate.confidence] * 10 +
        riskScore[a.estimate.risk] * 3 +
        (a.id === "baseline" ? 0 : 5);
      const sb =
        confScore[b.estimate.confidence] * 10 +
        riskScore[b.estimate.risk] * 3 +
        (b.id === "baseline" ? 0 : 5);
      return sb - sa;
    });
  // baseline hariç en iyi; yoksa baseline
  const nonBase = ranked.find((s) => s.id !== "baseline");
  return (nonBase ?? ranked[0])?.id ?? null;
}
