import type { DecisionEngineInput, ExpertFinding } from "@/lib/decision-engine/types";

export function runAdvertising(input: DecisionEngineInput): ExpertFinding {
  const evidence: string[] = [];
  const dataGaps: string[] = [];
  const c = input.connections;

  if (c?.metaConnected) evidence.push("Meta hesabı bağlı görünüyor.");
  else dataGaps.push("Meta Ads bağlantısı yok veya doğrulanmamış — harcama/performans okunamaz.");

  if (c?.googleConnected) evidence.push("Google hesabı bağlı görünüyor.");
  else dataGaps.push("Google Ads bağlantısı yok veya doğrulanmamış — harcama/performans okunamaz.");

  if (input.panel?.adRequests != null) {
    evidence.push(`Platform içi reklam talebi kaydı: ${input.panel.adRequests}.`);
  }

  dataGaps.push(
    "“Hangi reklam gereksiz maliyet?” sorusu gerçek platform spend + dönüşüm eşlemesi olmadan yanıtlanamaz."
  );

  return {
    expert: "advertising",
    title: "Reklam",
    summary:
      c?.metaConnected || c?.googleConnected
        ? "Hesap bağlantısı var; harcama senkronu FAZ 5+ job’ları ile tamamlanmalı."
        : "Reklam analizi NOT_CONFIGURED: önce Google/Meta bağlantısı (FAZ 3) gerekli.",
    evidence,
    dataGaps,
    confidence: "none",
    risk: "unknown",
  };
}
