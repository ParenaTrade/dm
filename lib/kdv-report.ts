/**
 * FAZ 13 — Sipariş KDV raporu (SAF modül; sunucu + istemci ortak).
 *
 * Sipariş kayıtlarındaki ANLIK GÖRÜNTÜ (tax_calculation_snapshot) ve tutarlar kullanılır;
 * geçmiş siparişler yeniden hesaplanmaz. İptal/ret edilen siparişler ('CANCELLED','REJECTED')
 * rapor toplamlarına dahil edilmez ve bir kez dışlanır (çifte düşme yok).
 * Yeni alanları olmayan eski siparişlerde kuruş kolonlarından (total_cents, kdv_cents,
 * subtotal_cents, discount_cents) türetilir; oran bilinmiyorsa "Belirtilmemiş" kovasına gider.
 */

export const KDV_REPORT_EXCLUDED_STATUSES = ["CANCELLED", "REJECTED"] as const;

export type KdvReportPreset = "today" | "week" | "month" | "all";

export type KdvReportOrderLine = {
  kdvRate: number | null;
  matrahCents: number;
  taxCents: number;
  totalCents: number;
};

export type KdvReportOrder = {
  id?: string | null;
  status?: string | null;
  createdAt?: string | null;
  totalCents?: number | null;
  subtotalCents?: number | null;
  discountCents?: number | null;
  kdvCents?: number | null;
  kdvRate?: number | null;
  taxCalculationSnapshot?: unknown;
};

export type KdvReportBucket = {
  rate: number | null;
  lineCount: number;
  matrahCents: number;
  taxCents: number;
  totalCents: number;
};

export type KdvReport = {
  preset: KdvReportPreset;
  from: string | null;
  to: string | null;
  /** Geçerli (iptal/ret hariç) sipariş sayısı. */
  orderCount: number;
  /** Hariç tutulan sipariş sayısı (CANCELLED + REJECTED; her sipariş bir kez). */
  excludedCount: number;
  /** KDV hariç satış (indirim sonrası matrah toplamı). */
  matrahCents: number;
  /** Toplam KDV. */
  taxCents: number;
  /** KDV dahil toplam satış. */
  totalCents: number;
  /** Oran bazında dağılım (artan oran; oranı bilinmeyenler sonda). */
  byRate: KdvReportBucket[];
};

const int = (n: unknown) => Math.max(0, Math.round(Number(n ?? 0) || 0));

export function isExcludedOrderStatus(status: unknown): boolean {
  const s = String(status ?? "").toUpperCase();
  return (KDV_REPORT_EXCLUDED_STATUSES as readonly string[]).includes(s);
}

/** Rapor aralığı: günlük (bugün), haftalık (son 7 gün), aylık (bu ay), tümü. */
export function kdvReportRange(preset: KdvReportPreset, now: Date = new Date()): { from: Date | null; to: Date | null } {
  if (preset === "all") return { from: null, to: null };
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (preset === "week") start.setDate(start.getDate() - 6);
  if (preset === "month") start.setDate(1);
  return { from: start, to: now };
}

type SnapshotLine = { kdvRate?: unknown; matrahCents?: unknown; taxCents?: unknown; totalCents?: unknown };
type SnapshotShape = {
  matrahCents?: unknown;
  taxCents?: unknown;
  totalCents?: unknown;
  lines?: unknown;
};

/** Siparişin vergi dökümü: önce anlık görüntü, yoksa eski kuruş kolonları. */
export function extractOrderTax(o: KdvReportOrder): { matrahCents: number; taxCents: number; totalCents: number; lines: KdvReportOrderLine[] } {
  const snap = o.taxCalculationSnapshot && typeof o.taxCalculationSnapshot === "object" ? (o.taxCalculationSnapshot as SnapshotShape) : null;
  if (snap && snap.matrahCents != null && snap.taxCents != null && snap.totalCents != null) {
    const lines: KdvReportOrderLine[] = Array.isArray(snap.lines)
      ? (snap.lines as SnapshotLine[])
          .filter((l) => l && typeof l === "object")
          .map((l) => {
            const rateNum = l.kdvRate == null || l.kdvRate === "" ? NaN : Number(l.kdvRate);
            return {
              kdvRate: Number.isFinite(rateNum) ? rateNum : null,
              matrahCents: int(l.matrahCents),
              taxCents: int(l.taxCents),
              totalCents: int(l.totalCents),
            };
          })
      : [];
    return { matrahCents: int(snap.matrahCents), taxCents: int(snap.taxCents), totalCents: int(snap.totalCents), lines };
  }
  // Eski sipariş: kuruş kolonları (geçmiş kayıtlar değiştirilmez; yalnız okunur).
  const tax = int(o.kdvCents);
  const total = o.totalCents != null ? int(o.totalCents) : int(o.subtotalCents) + tax;
  const matrah = Math.max(0, total - tax);
  const rateNum = o.kdvRate == null ? NaN : Number(o.kdvRate);
  const rate = Number.isFinite(rateNum) ? rateNum : null;
  return {
    matrahCents: matrah,
    taxCents: tax,
    totalCents: total,
    lines: [{ kdvRate: rate, matrahCents: matrah, taxCents: tax, totalCents: total }],
  };
}

export function buildOrderKdvReport(
  orders: KdvReportOrder[],
  opts: { preset?: KdvReportPreset; from?: Date | string | null; to?: Date | string | null; now?: Date } = {},
): KdvReport {
  const preset = opts.preset ?? "all";
  const now = opts.now ?? new Date();
  const range = kdvReportRange(preset, now);
  const fromDate = opts.from != null ? new Date(opts.from) : range.from;
  const toDate = opts.to != null ? new Date(opts.to) : range.to;
  const fromMs = fromDate && Number.isFinite(fromDate.getTime()) ? fromDate.getTime() : null;
  const toMs = toDate && Number.isFinite(toDate.getTime()) ? toDate.getTime() : null;

  let orderCount = 0;
  let excludedCount = 0;
  let matrahCents = 0;
  let taxCents = 0;
  let totalCents = 0;
  const buckets = new Map<string, KdvReportBucket>();

  for (const o of orders ?? []) {
    if (!o) continue;
    if (fromMs != null || toMs != null) {
      if (!o.createdAt) continue;
      const t = new Date(o.createdAt).getTime();
      if (!Number.isFinite(t)) continue;
      if (fromMs != null && t < fromMs) continue;
      if (toMs != null && t > toMs) continue;
    }
    if (isExcludedOrderStatus(o.status)) {
      excludedCount++;
      continue;
    }
    const tax = extractOrderTax(o);
    orderCount++;
    matrahCents += tax.matrahCents;
    taxCents += tax.taxCents;
    totalCents += tax.totalCents;
    for (const line of tax.lines) {
      const key = line.kdvRate == null ? "none" : String(line.kdvRate);
      const b = buckets.get(key) ?? { rate: line.kdvRate, lineCount: 0, matrahCents: 0, taxCents: 0, totalCents: 0 };
      b.lineCount++;
      b.matrahCents += line.matrahCents;
      b.taxCents += line.taxCents;
      b.totalCents += line.totalCents;
      buckets.set(key, b);
    }
  }

  const byRate = [...buckets.values()].sort((a, b) => {
    if (a.rate == null && b.rate == null) return 0;
    if (a.rate == null) return 1;
    if (b.rate == null) return -1;
    return a.rate - b.rate;
  });

  return {
    preset,
    from: fromDate && fromMs != null ? fromDate.toISOString() : null,
    to: toDate && toMs != null ? toDate.toISOString() : null,
    orderCount,
    excludedCount,
    matrahCents,
    taxCents,
    totalCents,
    byRate,
  };
}

/** İnsan-okur rapor satırları (işletme paneli + yönetici raporu ortak). */
export function kdvReportLines(r: KdvReport): Array<{ label: string; value: string }> {
  const money = (c: number) => `${(c / 100).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺`;
  const pct = (v: number) => `%${v.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`;
  const out = [
    { label: "Sipariş sayısı", value: String(r.orderCount) },
    { label: "KDV hariç satış (matrah)", value: money(r.matrahCents) },
    { label: "Toplam KDV", value: money(r.taxCents) },
    { label: "KDV dahil toplam satış", value: money(r.totalCents) },
  ];
  for (const b of r.byRate) {
    out.push({
      label: `Oran ${b.rate == null ? "belirtilmemiş" : pct(b.rate)} (${b.lineCount} kalem)`,
      value: `${money(b.matrahCents)} + KDV ${money(b.taxCents)} = ${money(b.totalCents)}`,
    });
  }
  if (r.excludedCount > 0) out.push({ label: "Hariç tutulan (iptal/ret)", value: String(r.excludedCount) });
  return out;
}
