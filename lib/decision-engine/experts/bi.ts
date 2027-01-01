import type { DecisionEngineInput, ExpertFinding } from "@/lib/decision-engine/types";

export function runBusinessIntelligence(input: DecisionEngineInput): ExpertFinding {
  const m = input.memory;
  const evidence: string[] = [];
  const dataGaps: string[] = [];

  const o30 = m.orders30d ?? m.orderCount ?? 0;
  const r30 = m.revenue30dCents ?? m.revenueCents ?? 0;
  const o7 = m.orders7d ?? 0;
  const r7 = m.revenue7dCents ?? 0;

  if (o30 === 0 && r30 === 0) {
    dataGaps.push("Son 30 günde orders tablosunda sayılan sipariş yok.");
  } else {
    evidence.push(
      `Son 30 gün: ${(r30 / 100).toLocaleString("tr-TR")} TL ciro, ${o30} sipariş (kaynak: orders).`
    );
    if (m.avgBasketCents != null) {
      evidence.push(`Ortalama sepet: ${(m.avgBasketCents / 100).toLocaleString("tr-TR")} TL.`);
    }
    evidence.push(
      `Son 7 gün: ${(r7 / 100).toLocaleString("tr-TR")} TL ciro, ${o7} sipariş.`
    );
  }

  // Basit trend: 7g vs 30g günlük ortalama
  let summary = "Sipariş verisine dayalı işletme özeti.";
  let risk: ExpertFinding["risk"] = "unknown";
  let confidence: ExpertFinding["confidence"] = o30 > 0 ? "medium" : "low";

  if (o30 >= 7) {
    const daily30 = o30 / 30;
    const daily7 = o7 / 7;
    if (daily7 < daily30 * 0.7 && daily30 > 0) {
      summary = "Son 7 günde sipariş temposu, 30 günlük ortalamanın altında.";
      risk = "medium";
      evidence.push(
        `Günlük ortalama sipariş: 30g ${daily30.toFixed(1)} vs 7g ${daily7.toFixed(1)}.`
      );
    } else if (daily7 > daily30 * 1.2) {
      summary = "Son 7 günde sipariş temposu 30 günlük ortalamanın üzerinde.";
      risk = "low";
      confidence = "medium";
    } else {
      summary = "Sipariş temposu 30 günlük ortalamaya yakın.";
      risk = "low";
    }
  }

  if (input.panel?.pageVisits != null) {
    evidence.push(`Sayfa görüntüleme (panel metrik): ${input.panel.pageVisits}.`);
  }

  return {
    expert: "business_intelligence",
    title: "İşletme zekâsı",
    summary,
    evidence,
    dataGaps,
    confidence,
    risk,
  };
}
