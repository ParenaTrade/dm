import type { DecisionEngineInput, ExpertFinding } from "@/lib/decision-engine/types";

export function runOperations(input: DecisionEngineInput): ExpertFinding {
  const m = input.memory;
  const evidence: string[] = [];
  const dataGaps: string[] = [];

  const hours = m.hourHistogram ?? [];
  const sum = hours.reduce((a, b) => a + b, 0);
  if (sum > 0) {
    const peak = hours.indexOf(Math.max(...hours));
    evidence.push(`Sipariş saat yoğunluğu tepe: ${String(peak).padStart(2, "0")}:00 (orders.created_at).`);
  } else {
    dataGaps.push("Saat histogramı için sipariş yok.");
  }

  if (m.topProducts?.length) {
    evidence.push(
      `En çok satan (adet/ciro sinyali): ${m.topProducts
        .slice(0, 3)
        .map((p) => p.name)
        .join(", ")}.`
    );
  } else {
    dataGaps.push("Ürün kırılımı: orders.items parse edilemedi veya boş.");
  }

  return {
    expert: "operations",
    title: "Operasyon",
    summary: sum > 0 ? "Sipariş zaman ve ürün dağılımı mevcut kayıtlardan çıkarıldı." : "Operasyon sinyali için sipariş verisi yetersiz.",
    evidence,
    dataGaps,
    confidence: sum > 0 ? "medium" : "low",
    risk: "low",
  };
}

export function runSeo(input: DecisionEngineInput): ExpertFinding {
  const gaps = [
    "Search Console bağlantısı ve sorgu verisi olmadan SEO gerileme nedeni kesinleştirilemez.",
  ];
  if (!input.connections?.googleConnected) {
    gaps.unshift("Google Search Console OAuth bağlı değil (FAZ 3).");
  }
  return {
    expert: "seo",
    title: "SEO",
    summary: "SEO analizi için Search Console verisi gerekli — şu an NOT_CONFIGURED düzeyinde.",
    evidence: [],
    dataGaps: gaps,
    confidence: "none",
    risk: "unknown",
  };
}

export function runCompetitor(_input: DecisionEngineInput): ExpertFinding {
  return {
    expert: "competitor",
    title: "Rakip zekâsı",
    summary: "Rakip takip modülü FAZ 7’de; şu an otomatik rakip fiyat değişimi üretilmiyor.",
    evidence: [],
    dataGaps: ["Tanımlı rakip listesi ve hukuka uygun gözlem kaynağı yok."],
    confidence: "none",
    risk: "unknown",
  };
}

export function runVoiceAdmin(_input: DecisionEngineInput): ExpertFinding {
  return {
    expert: "voice_admin",
    title: "Yönetici sesli asistan",
    summary: "Yönetici sesli asistan FAZ 8’de; sipariş sesli asistanı ile karıştırılmaz.",
    evidence: [],
    dataGaps: ["Yönetici onay akışlı sesli asistan henüz aktif değil."],
    confidence: "none",
    risk: "unknown",
  };
}
