/**
 * FAZ 4 — AI Decision Engine tipleri.
 * Desteklenmeyen tahminler "kesin" sunulmaz; confidence + assumptions zorunlu.
 */

export type ExpertId =
  | "business_intelligence"
  | "marketing"
  | "customer"
  | "advertising"
  | "seo"
  | "competitor"
  | "financial"
  | "operations"
  | "voice_admin";

export type RiskLevel = "low" | "medium" | "high" | "unknown";
export type ConfidenceLevel = "high" | "medium" | "low" | "none";

export type ExpertFinding = {
  expert: ExpertId;
  title: string;
  summary: string;
  /** Veriye dayalı maddeler */
  evidence: string[];
  /** Eksik veri uyarıları */
  dataGaps: string[];
  confidence: ConfidenceLevel;
  risk: RiskLevel;
};

export type ScenarioEstimate = {
  /** null = hesaplanamadı / tahmin üretilmedi */
  expectedRevenueCents: number | null;
  expectedOrderCount: number | null;
  estimatedCostCents: number | null;
  estimatedGrossProfitCents: number | null;
  suggestedAdBudgetCents: number | null;
  risk: RiskLevel;
  confidence: ConfidenceLevel;
  assumptions: string[];
  dataPeriodDays: number;
  notes: string[];
};

export type DecisionScenario = {
  id: string;
  title: string;
  description: string;
  expert: ExpertId;
  estimate: ScenarioEstimate;
  /** Mevcut sistemde uygulanabilir aksiyon ipucu (otomatik yayın YOK) */
  suggestedActions: string[];
};

export type DecisionQuestion =
  | "why_sales_down"
  | "top_selling_product"
  | "most_profitable_product"
  | "which_campaign_brings_customers"
  | "which_ad_wastes_budget"
  | "which_customer_segment_lost"
  | "competitor_price_change"
  | "best_campaign_scenario"
  | "how_to_use_ad_budget"
  | "why_seo_declining"
  | "overview";

export type DecisionRequest = {
  businessId: string;
  question?: DecisionQuestion | string;
  windowDays?: number;
};

export type DecisionResponse = {
  ok: true;
  businessId: string;
  question: string;
  asOf: string;
  findings: ExpertFinding[];
  scenarios: DecisionScenario[];
  /** En uygun senaryo (yoksa null) */
  recommendedScenarioId: string | null;
  /** Yöneticiye tek cümle özet */
  managerSummary: string;
  /** Kullanılan veri kaynakları */
  sourcesUsed: string[];
  limitations: string[];
};

export type DecisionEngineInput = {
  businessId: string;
  question?: string;
  windowDays?: number;
  /** FAZ 2 memory */
  memory: {
    revenueCents: number | null;
    revenue7dCents: number | null;
    revenue30dCents: number | null;
    orderCount: number | null;
    orders7d: number | null;
    orders30d: number | null;
    avgBasketCents: number | null;
    uniqueCustomers: number | null;
    newCustomers: number | null;
    repeatCustomers: number | null;
    repeatRate: number | null;
    topProducts: Array<{ name: string; quantity: number; revenueCents: number }>;
    hourHistogram: number[];
    dayHistogram: number[];
    netProfitAvailable: boolean;
    asOf: string;
  };
  panel?: {
    pageVisits?: number;
    campaignViews?: number;
    qrScans?: number;
    verifiedUsage?: number;
    publishedCampaigns?: number;
    adRequests?: number;
  };
  campaigns?: Array<{
    title: string;
    status: string;
    views?: number;
    clicks?: number;
    verifiedCount?: number;
  }>;
  connections?: {
    metaConfigured?: boolean;
    googleConfigured?: boolean;
    metaConnected?: boolean;
    googleConnected?: boolean;
  };
};
