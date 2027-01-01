import type { DecisionEngineInput, ExpertFinding } from "@/lib/decision-engine/types";

export function runCustomer(input: DecisionEngineInput): ExpertFinding {
  const m = input.memory;
  const evidence: string[] = [];
  const dataGaps: string[] = [];

  if (m.uniqueCustomers != null) {
    evidence.push(`Benzersiz müşteri (sipariş kimliği/telefon): ${m.uniqueCustomers}.`);
  }
  if (m.newCustomers != null) {
    evidence.push(`Pencerede yeni müşteri: ${m.newCustomers}.`);
  }
  if (m.repeatRate != null) {
    evidence.push(`Tekrar oranı: %${Math.round(m.repeatRate * 100)}.`);
  } else {
    dataGaps.push("Tekrar oranı için yeterli müşteri anahtarı yok.");
  }

  // "Kaybedilen segment" — sipariş dışı CRM yoksa dürüst gap
  dataGaps.push(
    "Kaybedilen müşteri segmenti için ayrı churn modeli ve uzun tarihçe gerekir; şu an kesin kayıp segmenti üretilmedi."
  );

  return {
    expert: "customer",
    title: "Müşteri ilişkileri",
    summary:
      m.repeatRate != null && m.repeatRate > 0.2
        ? "Tekrar sipariş tabanı var; sadakat kampanyası için uygun sinyaller mevcut."
        : "Müşteri tekrar sinyali zayıf veya veri sınırlı.",
    evidence,
    dataGaps,
    confidence: m.uniqueCustomers && m.uniqueCustomers > 0 ? "medium" : "low",
    risk: "low",
  };
}
