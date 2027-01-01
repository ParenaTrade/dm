/**
 * FAZ 4 — Merkezi Decision Engine.
 * Uzman modülleri çalıştırır, senaryoları birleştirir, yönetici özeti üretir.
 */
import { runBusinessIntelligence } from "@/lib/decision-engine/experts/bi";
import { runFinancial } from "@/lib/decision-engine/experts/financial";
import { runMarketing } from "@/lib/decision-engine/experts/marketing";
import { runCustomer } from "@/lib/decision-engine/experts/customer";
import { runAdvertising } from "@/lib/decision-engine/experts/advertising";
import {
  runCompetitor,
  runOperations,
  runSeo,
  runVoiceAdmin,
} from "@/lib/decision-engine/experts/ops_seo_comp";
import { buildScenarios, pickRecommended } from "@/lib/decision-engine/scenarios";
import type {
  DecisionEngineInput,
  DecisionQuestion,
  DecisionResponse,
  ExpertFinding,
} from "@/lib/decision-engine/types";

function answerFocus(question: string | undefined, findings: ExpertFinding[]): ExpertFinding[] {
  const q = (question ?? "overview").toLowerCase();
  const map: Record<string, ExpertFinding["expert"][]> = {
    why_sales_down: ["business_intelligence", "operations", "marketing"],
    top_selling_product: ["operations", "business_intelligence"],
    most_profitable_product: ["financial", "operations"],
    which_campaign_brings_customers: ["marketing"],
    which_ad_wastes_budget: ["advertising", "financial"],
    which_customer_segment_lost: ["customer"],
    competitor_price_change: ["competitor"],
    best_campaign_scenario: ["marketing", "business_intelligence"],
    how_to_use_ad_budget: ["advertising", "financial"],
    why_seo_declining: ["seo"],
    overview: [
      "business_intelligence",
      "marketing",
      "customer",
      "financial",
      "operations",
      "advertising",
    ],
  };

  const key = (Object.keys(map) as DecisionQuestion[]).find((k) => q === k || q.includes(k));
  const experts = map[key ?? "overview"];
  return findings.filter((f) => experts.includes(f.expert));
}

function managerSummary(
  question: string,
  findings: ExpertFinding[],
  recommendedId: string | null
): string {
  const gaps = findings.flatMap((f) => f.dataGaps).slice(0, 3);
  const tops = findings.filter((f) => f.confidence !== "none").slice(0, 2);

  if (question.includes("most_profitable") || question.includes("kârlı")) {
    return "En kârlı ürün net kâr için maliyet verisi gerektirir; sistemde doğrulanmış COGS yok — kârlılık sıralaması üretilmedi.";
  }
  if (question.includes("ad_waste") || question.includes("reklam gereksiz")) {
    return "Reklam israfı analizi için Meta/Google harcama senkronu gerekli; şu an yanıt verilemiyor (NOT_CONFIGURED).";
  }
  if (question.includes("competitor") || question.includes("rakip")) {
    return "Rakip fiyat değişimi FAZ 7 öncesi otomatik izlenmiyor.";
  }
  if (question.includes("seo")) {
    return "SEO gerileme nedeni için Search Console verisi bağlı değil.";
  }

  const parts: string[] = [];
  for (const f of tops) parts.push(f.summary);
  if (recommendedId) parts.push(`Önerilen senaryo: ${recommendedId} (illustrative; onay sonrası mevcut formlar kullanılır).`);
  if (gaps.length) parts.push(`Eksik veri: ${gaps[0]}`);
  return parts.join(" ") || "Yeterli veri yok; önce sipariş ve kampanya kayıtlarını doldurun.";
}

export function runDecisionEngine(input: DecisionEngineInput): DecisionResponse {
  const allFindings: ExpertFinding[] = [
    runBusinessIntelligence(input),
    runMarketing(input),
    runCustomer(input),
    runAdvertising(input),
    runFinancial(input),
    runOperations(input),
    runSeo(input),
    runCompetitor(input),
    runVoiceAdmin(input),
  ];

  const question = String(input.question ?? "overview");
  const findings = answerFocus(question, allFindings);
  const scenarios = buildScenarios(input);
  const recommendedScenarioId = pickRecommended(scenarios);

  const sourcesUsed = ["orders", "campaigns", "analytics_events (panel metrics)"];
  if (input.connections?.metaConnected) sourcesUsed.push("meta_connection");
  if (input.connections?.googleConnected) sourcesUsed.push("google_connection");

  const limitations = [
    "Net kâr / COGS yoksa kârlılık sıralaması yapılmaz.",
    "Reklam ROI’si platform harcaması olmadan hesaplanmaz.",
    "Senaryolardaki +% etki illustrative’dır; satış garantisi değildir.",
    "AI otomatik yayın veya bütçe harcamaz; yönetici onayı gerekir.",
  ];

  return {
    ok: true,
    businessId: input.businessId,
    question,
    asOf: input.memory.asOf || new Date().toISOString(),
    findings,
    scenarios,
    recommendedScenarioId,
    managerSummary: managerSummary(question, findings, recommendedScenarioId),
    sourcesUsed,
    limitations,
  };
}
