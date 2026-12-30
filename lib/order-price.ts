/**
 * FAZ 12C + FAZ 13 — Sipariş fiyat dökümü (SAF fonksiyonlar; sunucu + istemci ortak).
 *
 * Kural:
 *   1) Her kalem kendi KDV oranıyla (ürün oranı; yoksa işletme varsayılanı) hesaplanır.
 *   2) KDV HARİÇ fiyat: matrah = adet × fiyat; KDV = matrah × oran/100; toplam = matrah + KDV.
 *      KDV DAHİL fiyat: toplam = adet × fiyat; matrah = toplam / (1 + oran/100); KDV = toplam − matrah.
 *   3) Kampanya indirimi (en iyi tek kampanya) kalemlere ORANSAL dağıtılır ve matrahtan düşer.
 *   4) Sipariş toplamı = Σ kalem matrahı, Σ kalem KDV'si, Σ kalem toplamı (karma oranlar desteklenir).
 *   5) Tüm para matematiği tam sayı kuruş üzerinden (lib/kdv.ts) yapılır; kayan nokta hatası yoktur.
 */
import {
  KDV_RATE_OPTIONS,
  centsToAmount,
  computeLineTax,
  isValidKdvRate,
  rateToAmount,
  roundRate,
  type KdvRateSource,
} from "./kdv";

/** UI kısayolları (eski ad korunur). Doğrulama sabit listeye değil 0..100 aralığına göredir. */
export const KDV_RATES = KDV_RATE_OPTIONS;

export type PriceItem = {
  name: string;
  qty: number;
  unitPriceCents: number;
  /** Ürün bazlı KDV oranı (%); null/undefined → işletme varsayılanı. */
  kdvRate?: number | null;
  /** true = satış fiyatı KDV DAHİL; false/undefined = KDV HARİÇ. */
  kdvIncluded?: boolean | null;
  /** Sipariş kalemi eşleştirmesi için ürün kimliği (opsiyonel). */
  productId?: string | null;
  options?: Array<{ name: string; wanted: boolean }>;
};

export type PriceCampaign = {
  title: string;
  discountPercent?: number | null;
  discountAmountCents?: number | null;
  minBasketCents?: number | null;
  /** Eski tekli kapsam (geriye uyum); yeni kod serviceModes kullanır. */
  serviceMode?: string | null;
  /** FAZ 12C-3 — çoklu sipariş tipi kapsamı (gel-al / rezerve / paket servis). */
  serviceModes?: string[] | null;
  /** FAZ 12C-3 — ödeme kapsamı; DİZİDE TEK eleman varsa yalnız o ödemede geçerli
   *  (ör. yalnız CASH_DOOR → "nakite özel indirim"; iki eleman/boş → her ikisinde). */
  paymentScope?: string[] | null;
  startsAt?: string | null;
  endsAt?: string | null;
};

export type OrderMode = "GEL_AL" | "REZERVE" | "PAKET_SERVIS";

/** Kalem bazında KDV dökümü (sipariş anında order_details'a yazılan değerlerin kaynağı). */
export type PriceLineDetail = {
  productId: string | null;
  name: string;
  qty: number;
  unitPriceCents: number;
  /** Uygulanan KDV oranı (%). */
  kdvRate: number;
  kdvIncluded: boolean;
  /** İndirim ve KDV öncesi brüt (KDV dahil fiyatta KDV de içinde). */
  grossCents: number;
  discountShareCents: number;
  /** İndirim sonrası KDV hariç matrah. */
  matrahCents: number;
  taxCents: number;
  totalCents: number;
  options?: Array<{ name: string; wanted: boolean }>;
};

export type PriceBreakdown = {
  /** İndirim öncesi matrah (KDV hariç; KDV dahil fiyatların içinden ayrıştırılmış). */
  subtotalCents: number;
  discountCents: number;
  /** İndirim sonrası KDV hariç matrah (Σ kalem matrahı). */
  matrahCents: number;
  /** Toplam KDV (kdvCents ile aynı; yeni ad). */
  taxCents: number;
  /** Toplam KDV (eski ad). */
  kdvCents: number;
  /** Genel toplam (KDV dahil) = matrahCents + taxCents. */
  totalCents: number;
  campaignTitle: string | null;
  /** Tek oranlı siparişte o oran; karma oranlı siparişte null. */
  kdvRate: number | null;
  lines: PriceLineDetail[];
};

const cents = (n: unknown) => Math.max(0, Math.round(Number(n ?? 0) || 0));

export function normalizeKdv(rate: unknown, fallback: number): number {
  // null/undefined (girilmemiş) İŞLETME varsayılanına düşer (Number(null) === 0 tuzağı).
  if (rate == null || rate === "") return roundRate(fallback, 0);
  const r = Number(rate);
  return isValidKdvRate(r) ? roundRate(r) : roundRate(fallback, 0);
}

/** Kampanya mod kapsamı: çoklu service_modes (yoksa eski tekli service_mode). */
export function campaignCoversMode(campaign: PriceCampaign, mode: OrderMode | null): boolean {
  const modes = campaign.serviceModes?.length
    ? campaign.serviceModes
    : campaign.serviceMode
      ? campaign.serviceMode === "ALL"
        ? ["GEL_AL", "REZERVE", "PAKET_SERVIS"]
        : [campaign.serviceMode]
      : null;
  if (!modes || modes.length === 3) return true;
  if (!mode) return true; // mod henüz bilinmiyorsa kapsam ihlali sayılmaz
  return modes.includes(mode);
}

/** FAZ 12C-3 — ödeme kapsamı: yalnız TEK elemanlı ödeme seçiliyken indirim
 *  uygulanır (ör. nakite özel %30). İkisi de seçili/boş → her ödemede geçerli;
 *  ödeme henüz SEÇİLMEDİYSE tek-ödemeye özel kampanyanın indirimi gösterilmez
 *  (yanıltıcı toplam olmasın diye muhafazakâr yaklaşım). */
export function campaignCoversPayment(campaign: PriceCampaign, payment: string | null | undefined): boolean {
  const only = campaign.paymentScope?.length === 1 ? campaign.paymentScope[0] : null;
  if (!only) return true;
  if (!payment) return false;
  return payment === only;
}

function campaignActiveNow(c: PriceCampaign, now: Date): boolean {
  const start = c.startsAt ? new Date(c.startsAt).getTime() : null;
  const end = c.endsAt ? new Date(c.endsAt).getTime() : null;
  const t = now.getTime();
  if (start != null && Number.isFinite(start) && t < start) return false;
  if (end != null && Number.isFinite(end) && t > end) return false;
  return true;
}

/** Verilen satırlara uygulanabilir EN İYİ tek kampanyayı seçer (yoksa null). */
export function bestCampaign(
  items: PriceItem[],
  campaigns: PriceCampaign[],
  mode: OrderMode | null,
  now: Date = new Date(),
  /** FAZ 12C-3 — ödeme yöntemi: tek-ödemeye özel kampanyalar yalnız onda geçerli. */
  payment: string | null = null,
): PriceCampaign | null {
  const subtotal = items.reduce((s, it) => s + Math.max(1, Math.round(Number(it.qty ?? 1))) * cents(it.unitPriceCents), 0);
  let best: PriceCampaign | null = null;
  let bestDiscount = 0;
  for (const c of campaigns) {
    if (!campaignCoversMode(c, mode)) continue;
    if (!campaignCoversPayment(c, payment)) continue;
    if (!campaignActiveNow(c, now)) continue;
    const minB = c.minBasketCents == null ? 0 : cents(c.minBasketCents);
    if (subtotal < minB) continue;
    if (!(c.discountPercent || c.discountAmountCents)) continue;
    const d =
      c.discountPercent && c.discountPercent > 0
        ? Math.min(subtotal, Math.round((subtotal * Number(c.discountPercent)) / 100))
        : Math.min(subtotal, cents(c.discountAmountCents));
    if (d > bestDiscount) {
      bestDiscount = d;
      best = c;
    }
  }
  return best;
}

/**
 * Dökümü hesaplar. Kampanya verilmezse `bestCampaign` ile seçilir.
 * İndirim satırlara ORANSAL dağıtılır; her satıra KDV kendi oranı ve dahil/hariç bilgisiyle uygulanır.
 */
export function computeTotals(input: {
  items: PriceItem[];
  businessKdvRate: number;
  campaign?: PriceCampaign | null;
  mode?: OrderMode | null;
  /** FAZ 12C-3 — ödeme yöntemi (tek-ödemeye özel kampanya kapsamı için). */
  payment?: string | null;
  now?: Date;
}): PriceBreakdown {
  const items = input.items.map((it) => ({
    name: it.name,
    qty: Math.max(1, Math.min(99, Math.round(Number(it.qty ?? 1)))),
    unitPriceCents: cents(it.unitPriceCents),
    kdvRate: normalizeKdv(it.kdvRate, input.businessKdvRate),
    kdvIncluded: it.kdvIncluded === true,
    productId: it.productId ?? null,
    options: it.options,
  }));
  const grossTotal = items.reduce((s, it) => s + it.qty * it.unitPriceCents, 0);
  const campaign =
    input.campaign === undefined
      ? bestCampaign(items, [], input.mode ?? null, input.now ?? new Date(), input.payment ?? null)
      : input.campaign;
  const rawDiscount = campaign
    ? campaign.discountPercent && campaign.discountPercent > 0
      ? Math.round((grossTotal * Number(campaign.discountPercent)) / 100)
      : cents(campaign.discountAmountCents)
    : 0;
  const discountCents = Math.min(grossTotal, Math.max(0, rawDiscount));

  let subtotalCents = 0;
  let matrahCents = 0;
  let taxCents = 0;
  let totalCents = 0;
  let allocated = 0;
  const lines: PriceLineDetail[] = [];

  items.forEach((it, i) => {
    const gross = it.qty * it.unitPriceCents;
    // Son satıra yuvarlama artığı düşülür (toplamda indirim = discountCents birebir).
    const share =
      i === items.length - 1
        ? discountCents - allocated
        : grossTotal > 0
          ? Math.round((discountCents * gross) / grossTotal)
          : 0;
    allocated += share;
    const t = computeLineTax({ unitPriceCents: it.unitPriceCents, qty: it.qty, rate: it.kdvRate, included: it.kdvIncluded, discountCents: share });
    subtotalCents += t.grossMatrahCents;
    matrahCents += t.matrahCents;
    taxCents += t.taxCents;
    totalCents += t.totalCents;
    lines.push({
      productId: it.productId,
      name: it.name,
      qty: it.qty,
      unitPriceCents: it.unitPriceCents,
      kdvRate: it.kdvRate,
      kdvIncluded: it.kdvIncluded,
      grossCents: gross,
      discountShareCents: share,
      matrahCents: t.matrahCents,
      taxCents: t.taxCents,
      totalCents: t.totalCents,
      ...(it.options?.length ? { options: it.options } : {}),
    });
  });

  const distinctRates = Array.from(new Set(lines.map((l) => l.kdvRate)));
  const kdvRate = distinctRates.length === 1 ? distinctRates[0] : null;

  return {
    subtotalCents,
    discountCents,
    matrahCents,
    taxCents,
    kdvCents: taxCents,
    totalCents,
    campaignTitle: campaign ? campaign.title : null,
    kdvRate,
    lines,
  };
}

/** İnsan-okur döküm satırları (widget/panel/fiş ortak): MATRAH · [indirim] · KDV · GENEL TOPLAM. */
export function breakdownLines(b: PriceBreakdown): Array<{ label: string; value: string; tone?: "discount" | "kdv" | "mid" }> {
  const money = (c: number) => `${(c / 100).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺`;
  const out: Array<{ label: string; value: string; tone?: "discount" | "kdv" | "mid" }> = [
    { label: "Matrah (KDV hariç)", value: money(b.matrahCents) },
  ];
  if (b.discountCents > 0) {
    out.push({
      label: `Kampanya indirimi${b.campaignTitle ? ` (${b.campaignTitle})` : ""}`,
      value: `−${money(b.discountCents)}`,
      tone: "discount",
    });
  }
  out.push({ label: "KDV", value: `+${money(b.taxCents)}`, tone: "kdv" });
  out.push({ label: "Genel Toplam", value: money(b.totalCents), tone: "mid" });
  return out;
}

/* ------------------------------------------------------------------ *
 * Sipariş kaydı için yük (orders + order_details) — SUNUCUDA hesaplanır
 * ------------------------------------------------------------------ */

export type OrderDetailPayload = {
  product_id: string | null;
  product_name: string;
  quantity: number;
  /** NUMERIC(12,2) metni — birim satış fiyatı (kdv_included ise KDV dahil). */
  unit_price: string;
  kdv_rate: string;
  subtotal_amount: string;
  tax_amount: string;
  total_amount: string;
  kdv_included: boolean;
  options?: Array<{ name: string; wanted: boolean }>;
};

export type OrderAmountPayload = {
  subtotal_amount: string;
  tax_amount: string;
  total_amount: string;
  kdv_rate: string | null;
  tax_calculation_snapshot: Record<string, unknown>;
};

/**
 * Dökümden orders KDV alanlarını, anlık görüntüyü ve kalem (order_details) satırlarını üretir.
 * Tamamen deterministiktir; aynı döküm aynı sipariş kaydını verir.
 */
export function buildOrderTaxPayload(
  b: PriceBreakdown,
  ctx: {
    businessKdvRate: number;
    businessKdvSource?: KdvRateSource | string | null;
    sectorKey?: string | null;
    kdvRateFallback?: boolean;
    campaign?: PriceCampaign | null;
    now?: string;
  },
): { amounts: OrderAmountPayload; details: OrderDetailPayload[] } {
  const now = ctx.now ?? new Date().toISOString();
  const details: OrderDetailPayload[] = b.lines.map((l) => ({
    product_id: l.productId ?? null,
    product_name: l.name,
    quantity: l.qty,
    unit_price: centsToAmount(l.unitPriceCents),
    kdv_rate: rateToAmount(l.kdvRate),
    subtotal_amount: centsToAmount(l.matrahCents),
    tax_amount: centsToAmount(l.taxCents),
    total_amount: centsToAmount(l.totalCents),
    kdv_included: l.kdvIncluded,
    ...(l.options?.length ? { options: l.options } : {}),
  }));

  const snapshot: Record<string, unknown> = {
    version: 1,
    computedAt: now,
    businessKdvRate: roundRate(ctx.businessKdvRate),
    businessKdvRateSource: ctx.businessKdvSource ?? null,
    sectorKey: ctx.sectorKey ?? null,
    kdvRateFallback: Boolean(ctx.kdvRateFallback),
    campaign: ctx.campaign
      ? {
          title: ctx.campaign.title,
          discountPercent: ctx.campaign.discountPercent ?? null,
          discountAmountCents: ctx.campaign.discountAmountCents ?? null,
        }
      : null,
    campaignTitle: b.campaignTitle,
    subtotalCents: b.subtotalCents,
    discountCents: b.discountCents,
    matrahCents: b.matrahCents,
    taxCents: b.taxCents,
    totalCents: b.totalCents,
    kdvRate: b.kdvRate,
    lines: b.lines.map((l) => ({
      productId: l.productId ?? null,
      name: l.name,
      qty: l.qty,
      unitPriceCents: l.unitPriceCents,
      kdvRate: l.kdvRate,
      kdvIncluded: l.kdvIncluded,
      grossCents: l.grossCents,
      discountShareCents: l.discountShareCents,
      matrahCents: l.matrahCents,
      taxCents: l.taxCents,
      totalCents: l.totalCents,
    })),
  };

  return {
    amounts: {
      subtotal_amount: centsToAmount(b.matrahCents),
      tax_amount: centsToAmount(b.taxCents),
      total_amount: centsToAmount(b.totalCents),
      kdv_rate: b.kdvRate == null ? null : rateToAmount(b.kdvRate),
      tax_calculation_snapshot: snapshot,
    },
    details,
  };
}
