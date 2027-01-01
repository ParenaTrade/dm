/**
 * FAZ 2 — İşletme hafızası / metrik tipleri.
 * Sahte kâr veya tahminî maliyet üretilmez.
 */

export type MetricSource =
  | "orders" // orders.total_cents (DampingVar sipariş kaydı)
  | "campaign_usages" // QR doğrulama
  | "analytics_events"
  | "campaigns"
  | "growth_profile" // işletmenin elle girdiği profil
  | "unavailable";

export type MetricValue = {
  value: number | null;
  /** null = hesaplanamadı / veri yok */
  unit: "cents" | "count" | "ratio" | "percent";
  source: MetricSource;
  asOf: string; // ISO
  windowDays?: number;
  note?: string;
};

export type OrderLite = {
  id: string;
  status: string;
  totalCents: number;
  subtotalCents?: number;
  discountCents?: number;
  customerId?: string | null;
  customerPhone?: string | null;
  source?: string | null;
  deliveryType?: string | null;
  createdAt: string; // ISO
  items?: unknown;
};

export type ProductSaleAgg = {
  name: string;
  quantity: number;
  revenueCents: number;
  source: MetricSource;
};

export type BusinessMemoryMetrics = {
  businessId: string;
  asOf: string;
  windowDays: number;

  /** Sipariş cirosu (yalnızca orders tablosu; iptal/red hariç tercihen COMPLETED+READY+PREPARING+NEW/CONFIRMED politikası aşağıda). */
  revenueCents: MetricValue;
  orderCount: MetricValue;
  avgBasketCents: MetricValue;
  completedOrderCount: MetricValue;

  /** Günlük / haftalık / aylık pencereler (aynı kaynaktan). */
  revenueTodayCents: MetricValue;
  revenue7dCents: MetricValue;
  revenue30dCents: MetricValue;
  ordersToday: MetricValue;
  orders7d: MetricValue;
  orders30d: MetricValue;

  /** Müşteri (telefon veya customer_id ile). */
  uniqueCustomers: MetricValue;
  newCustomers: MetricValue;
  repeatCustomers: MetricValue;
  repeatRate: MetricValue;

  /** Ürün bazlı (items jsonb içinden; parse edilebilirse). */
  topProducts: ProductSaleAgg[];

  /** Saat / gün histogram (sipariş created_at). Veri yoksa sıfır dizi + source unavailable değil orders. */
  hourHistogram: number[]; // length 24
  dayHistogram: number[]; // length 7 (Pazar=0)
  histogramSource: MetricSource;
  histogramAsOf: string;

  /** Elle girilen büyüme profili (ayrı kaynak; sipariş cirosu ile karıştırılmaz). */
  profileMonthlyRevenueCents: MetricValue;
  profileAvgBasketCents: MetricValue;
  profileMarginPct: MetricValue;

  /**
   * Net kâr: maliyet verisi yoksa null + açıklama.
   * Asla tahmin üretilmez.
   */
  netProfitCents: MetricValue;
};

/** AI BusinessSnapshot.stats ile uyumlu düz alanlar + meta. */
export type AiStatsFromMemory = {
  pageViews: number;
  campaignViews: number;
  qrGenerated: number;
  qrRedeemed: number;
  transactionCount: number;
  revenueCents: number;
  avgBasketCents: number;
  newCustomers: number;
  repeatRate: number;
  hourHistogram: number[];
  dayHistogram: number[];
  /** Meta: hangi alan gerçek siparişten geldi */
  _meta: {
    revenueSource: MetricSource;
    revenueAsOf: string;
    avgBasketSource: MetricSource;
    histogramSource: MetricSource;
    netProfitAvailable: boolean;
  };
};
