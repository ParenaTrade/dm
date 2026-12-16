/** İstemci + sunucu ortak: etkileşim sayaçları tipleri ve biçimlendirme. */
export const METRICS = ["likes", "comments", "followers"] as const;
export type Metric = (typeof METRICS)[number];

/** null = bu metrik için henüz doğrulanmış veri yok ("—" gösterilir). */
export type EngagementTotals = Record<Metric, number | null>;

export type EngagementSnapshot = {
  /** En az bir metrik için gerçek veri var mı? */
  available: boolean;
  totals: EngagementTotals;
  /** En son güncellenen metriğin zamanı (ISO) */
  updatedAt: string | null;
};

/** Tek pakette kabul edilen en büyük artış (hatalı/aşırı veriye karşı sigorta). */
export const MAX_DELTA = 1_000_000_000;

export const EMPTY_TOTALS: EngagementTotals = { likes: null, comments: null, followers: null };

/** Türkçe binlik ayırıcı (her zaman noktalı): 247395261 → "247.395.261". Intl'e bağlı değil, sunucu/tarayıcıda aynı. */
export function formatTr(value: number): string {
  return String(Math.max(0, Math.round(value))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}
