import type { DecisionEngineInput, ExpertFinding } from "@/lib/decision-engine/types";

export function runMarketing(input: DecisionEngineInput): ExpertFinding {
  const evidence: string[] = [];
  const dataGaps: string[] = [];
  const camps = input.campaigns ?? [];
  const published = camps.filter((c) => String(c.status).toUpperCase() === "PUBLISHED");

  evidence.push(`Kampanya kaydı: ${camps.length} (yayında: ${published.length}).`);
  if (input.panel?.campaignViews != null) {
    evidence.push(`Kampanya görüntüleme: ${input.panel.campaignViews}.`);
  }
  if (input.panel?.verifiedUsage != null) {
    evidence.push(`Doğrulanmış QR kullanımı: ${input.panel.verifiedUsage}.`);
  }

  let best: { title: string; score: number } | null = null;
  for (const c of camps) {
    const score = (c.verifiedCount ?? 0) * 10 + (c.clicks ?? 0) * 2 + (c.views ?? 0);
    if (!best || score > best.score) best = { title: c.title, score };
  }
  if (best && best.score > 0) {
    evidence.push(`En yüksek etkileşim skoru: “${best.title}” (views/clicks/verified bileşik).`);
  } else {
    dataGaps.push("Kampanya dönüşüm karşılaştırması için yeterli usage/click verisi yok.");
  }

  return {
    expert: "marketing",
    title: "Pazarlama",
    summary:
      published.length === 0
        ? "Yayında kampanya yok veya veri zayıf; önce yayınlı kampanya ve ölçüm gerekli."
        : "Kampanya etkileşimleri mevcut kayıtlardan özetlendi; garanti satış artışı iddia edilmez.",
    evidence,
    dataGaps,
    confidence: camps.length > 0 ? "medium" : "low",
    risk: "low",
  };
}
