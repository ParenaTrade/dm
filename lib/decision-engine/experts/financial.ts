import type { DecisionEngineInput, ExpertFinding } from "@/lib/decision-engine/types";

export function runFinancial(input: DecisionEngineInput): ExpertFinding {
  const m = input.memory;
  const evidence: string[] = [];
  const dataGaps: string[] = [];

  if (m.revenue30dCents != null && m.revenue30dCents > 0) {
    evidence.push(
      `30 günlük sipariş cirosu: ${(m.revenue30dCents / 100).toLocaleString("tr-TR")} TL (orders).`
    );
  } else {
    dataGaps.push("Ciro için yeterli sipariş kaydı yok.");
  }

  if (!m.netProfitAvailable) {
    dataGaps.push(
      "Net kâr hesaplanamıyor: ürün maliyeti (COGS) ve işletme giderleri doğrulanmış değil. Tahmin üretilmedi."
    );
  }

  dataGaps.push(
    "Reklam harcaması / CAC / ROI: Meta-Google bağlantısı ve harcama senkronu olmadan hesaplanmaz."
  );

  return {
    expert: "financial",
    title: "Finansal analiz",
    summary: m.netProfitAvailable
      ? "Ciro ve kâr verisi mevcut."
      : "Yalnızca ciro (sipariş) raporlanabilir; net kâr ve reklam ROI’si veri eksikliği nedeniyle verilmiyor.",
    evidence,
    dataGaps,
    confidence: m.revenue30dCents && m.revenue30dCents > 0 ? "medium" : "low",
    risk: "unknown",
  };
}
