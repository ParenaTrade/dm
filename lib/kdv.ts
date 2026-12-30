/**
 * FAZ 13 — Sektörel KDV politikası ve kuruş hassasiyetli KDV matematiği (SAF modül).
 *
 * İlkeler:
 *  - Oranlar koda gömülü DEĞİLDİR: sektör/kategori varsayılanları `kdv_rate_policies`
 *    tablosundan gelir (admin panelinden güncellenir). Buradaki `KDV_POLICY_SEED`
 *    yalnız migration başlangıç değerlerinin aynası ve testler içindir.
 *  - Sektör eşleşmezse TAHMİNİ oran atanmaz → `needsReview: true`.
 *  - Manuel/yönetici kaynaklı işletme oranı sonraki içe aktarmalarda korunur.
 *  - Tüm para hesabı tam sayı kuruş üzerinden yapılır (kayan nokta hatası yok).
 *  - Sunucu ve istemci aynı fonksiyonları kullanır (bu dosya bağımlılıksızdır).
 */

export type KdvRateSource = "sector_default" | "admin" | "manual";

export type KdvPolicy = {
  sectorKey: string;
  category: string;
  rate: number;
  label?: string;
  legalBasis?: string | null;
  active?: boolean;
};

/** UI kısayol listesi — doğrulama sabit listeye değil 0..100 aralığına göredir (mevzuat değişebilir). */
export const KDV_RATE_OPTIONS = [0, 1, 8, 10, 18, 20] as const;

/** Migration 20261230000002 başlangıç satırlarının aynası (test + politika tablosu yokken referans). */
export const KDV_POLICY_SEED: KdvPolicy[] = [
  { sectorKey: "restoran", category: "", rate: 10, label: "Restoran — yiyecek ve alkolsüz içecek sunumu", legalBasis: "KDVK m.28 / 2007/13033 sayılı BKK: yiyecek-içecek sunumu %10", active: true },
  { sectorKey: "restoran", category: "alkollu", rate: 20, label: "Restoran — alkollü içecekler", legalBasis: "Alkollü içecekler genel oran %20", active: true },
  { sectorKey: "kafe", category: "", rate: 10, label: "Kafe — yiyecek ve alkolsüz içecek sunumu", legalBasis: "KDVK m.28 / 2007/13033 sayılı BKK: yiyecek-içecek sunumu %10", active: true },
  { sectorKey: "kafe", category: "alkollu", rate: 20, label: "Kafe — alkollü içecekler", legalBasis: "Alkollü içecekler genel oran %20", active: true },
  { sectorKey: "pastane", category: "", rate: 10, label: "Pastane — unlu mamul / tatlı sunumu", legalBasis: "KDVK m.28 / 2007/13033 sayılı BKK: yiyecek sunumu %10", active: true },
];

/** Eski sipariş kodunun işletme oranı yokken kullandığı yedek (davranış korunur; snapshot'ta işaretlenir). */
export const FALLBACK_BUSINESS_KDV = 20;

/** Türkçe karakterleri sadeleştirip küçük harfe çevirir. */
export function foldKdvKey(raw: unknown): string {
  return String(raw ?? "")
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .replace(/İ/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const SECTOR_ALIASES: Record<string, string> = {
  restaurant: "restoran",
  restoran: "restoran",
  lokanta: "restoran",
  "yiyecek icecek": "restoran",
  cafe: "kafe",
  kafe: "kafe",
  kahve: "kafe",
  kahveci: "kafe",
  bakery: "pastane",
  pastane: "pastane",
  firin: "pastane",
  "unlu mamul": "pastane",
  tatlici: "pastane",
  market: "market",
  supermarket: "market",
  bakkal: "market",
  magaza: "magaza",
  store: "magaza",
  hizmet: "hizmet",
  service: "hizmet",
  yapi: "yapi",
};

/** Sektör anahtarını kanonik hâle getirir (restaurant→restoran, cafe→kafe, bakery→pastane). */
export function normalizeSectorKey(raw: unknown): string | null {
  const k = foldKdvKey(raw);
  if (!k) return null;
  if (SECTOR_ALIASES[k]) return SECTOR_ALIASES[k];
  const first = k.split(" ")[0];
  return SECTOR_ALIASES[first] ?? k;
}

const ALCOHOL_HINTS = ["alkol", "icki", "sarap", "bira", "raki", "viski", "votka", "cin", "kokteyl", "cocktail", "beer", "wine", "liquor", "aperatif"];
const CATEGORY_ALIAS_KEYS: Array<{ canonical: string; hints: string[] }> = [
  { canonical: "alkollu", hints: ALCOHOL_HINTS },
];

/** Kategori metnini politika kategori anahtarına indirger ('' = sektör varsayılanı). */
export function normalizeCategoryKey(raw: unknown): string {
  const folded = foldKdvKey(raw);
  if (!folded) return "";
  for (const group of CATEGORY_ALIAS_KEYS) {
    if (group.hints.some((h) => folded.includes(h))) return group.canonical;
  }
  return folded.replace(/ /g, "_");
}

/** KDV oranı geçerli mi? 0..100 arası, en fazla 2 ondalık (mevzuat oranları sabit liste değildir). */
export function isValidKdvRate(value: unknown): boolean {
  if (value === null || value === undefined || value === "") return false;
  const n = Number(value);
  if (!Number.isFinite(n)) return false;
  if (n < 0 || n > 100) return false;
  return Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;
}

/** Oranı 2 ondalığa yuvarlar. */
export function roundRate(value: unknown, fallback = 0): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(0, Math.min(100, n)) * 100) / 100;
}

/** Oranı baz puana çevirir (10 → 1000, 10.5 → 1050). Tam sayı aritmetiği için. */
export function rateToBasisPoints(rate: number): number {
  return Math.round(roundRate(rate) * 100);
}

/** İşletme oranı yoksa (inceleme bekliyor) eski varsayılana düşer ve bunu işaretler. */
export function businessRateOrFallback(rate: number | null | undefined): { rate: number; fallback: boolean } {
  if (rate != null && isValidKdvRate(rate)) return { rate: Number(rate), fallback: false };
  return { rate: FALLBACK_BUSINESS_KDV, fallback: true };
}

/* ------------------------------------------------------------------ *
 * Politika çözümleme
 * ------------------------------------------------------------------ */

export function findSectorDefaultRate(sectorKey: string | null, policies: KdvPolicy[]): KdvPolicy | null {
  if (!sectorKey) return null;
  const hit = policies.find(
    (p) => p.active !== false && normalizeSectorKey(p.sectorKey) === sectorKey && normalizeCategoryKey(p.category) === "",
  );
  return hit && isValidKdvRate(hit.rate) ? hit : null;
}

export function findCategoryRate(sectorKey: string | null, category: unknown, policies: KdvPolicy[]): KdvPolicy | null {
  const cat = normalizeCategoryKey(category);
  if (!sectorKey || !cat) return null;
  const hit = policies.find(
    (p) => p.active !== false && normalizeSectorKey(p.sectorKey) === sectorKey && normalizeCategoryKey(p.category) === cat && normalizeCategoryKey(p.category) !== "",
  );
  return hit && isValidKdvRate(hit.rate) ? hit : null;
}

export type ImportKdvResolution = {
  sectorKey: string | null;
  matched: boolean;
  rate: number | null;
  label: string | null;
  legalBasis: string | null;
  needsReview: boolean;
};

/** İçe aktarılan işletmenin sektörüne göre KDV oranını politika tablosundan çözer. */
export function resolveImportKdvRate(input: {
  sectorKey?: string | null;
  category?: string | null;
  policies: KdvPolicy[] | null | undefined;
}): ImportKdvResolution {
  const sector = normalizeSectorKey(input.sectorKey);
  const policies = (input.policies ?? []).filter((p) => p.active !== false && isValidKdvRate(p.rate));
  const policy = findSectorDefaultRate(sector, policies) ?? findCategoryRate(sector, input.category, policies);
  if (!policy) {
    return { sectorKey: sector, matched: false, rate: null, label: null, legalBasis: null, needsReview: true };
  }
  return {
    sectorKey: sector,
    matched: true,
    rate: roundRate(policy.rate),
    label: policy.label ?? null,
    legalBasis: policy.legalBasis ?? null,
    needsReview: false,
  };
}

/* ------------------------------------------------------------------ *
 * İşletme oranı: içe aktarma / yeniden içe aktarma planı
 * ------------------------------------------------------------------ */

export type BusinessKdvState = {
  kdvRate: number | null;
  kdvRateSource: KdvRateSource;
  kdvVerifiedAt?: string | null;
  kdvNeedsReview?: boolean;
};

export type ImportKdvPlan = {
  kdvRate: number | null;
  kdvRateSource: KdvRateSource;
  kdvVerifiedAt: string | null;
  kdvNeedsReview: boolean;
  changed: boolean;
  reason:
    | "new_sector_default"
    | "new_needs_review"
    | "kept_manual"
    | "kept_admin"
    | "updated_sector_default"
    | "unchanged_needs_review"
    | "unchanged";
};

/**
 * İçe aktarma sırasında işletme KDV alanlarını planlar.
 *  - Yeni işletme + eşleşen sektör → sektör varsayılanı (source: sector_default, verified: now).
 *  - Yeni işletme + eşleşmeyen sektör → oran ATANMAZ (null), manuel inceleme işareti.
 *  - Mevcut işletme + atanmış manuel/admin oran → DOKUNULMAZ (manuel oran ezilmez).
 *  - Mevcut işletme + sector_default (veya oranı hiç yok) → sektör eşleşiyorsa yeni sektör oranı yazılır.
 */
export function planBusinessKdvOnImport(input: {
  existing: BusinessKdvState | null;
  sectorKey?: string | null;
  category?: string | null;
  policies: KdvPolicy[] | null | undefined;
  now?: string;
}): ImportKdvPlan {
  const now = input.now ?? new Date().toISOString();
  const res = resolveImportKdvRate({ sectorKey: input.sectorKey, category: input.category, policies: input.policies });
  const ex = input.existing;

  // Korunan oran yalnız ATANMIŞ (null olmayan) manuel/yönetici orandır; oranı hiç olmayan
  // (inceleme bekleyen) işletme sektörü eşleşince sektör varsayılanını alabilir.
  if (ex && ex.kdvRate != null && (ex.kdvRateSource === "manual" || ex.kdvRateSource === "admin")) {
    return {
      kdvRate: ex.kdvRate,
      kdvRateSource: ex.kdvRateSource,
      kdvVerifiedAt: ex.kdvVerifiedAt ?? null,
      kdvNeedsReview: false,
      changed: false,
      reason: ex.kdvRateSource === "admin" ? "kept_admin" : "kept_manual",
    };
  }

  if (res.matched && res.rate != null) {
    if (ex && ex.kdvRate === res.rate && ex.kdvRateSource === "sector_default" && ex.kdvVerifiedAt) {
      return {
        kdvRate: res.rate,
        kdvRateSource: "sector_default",
        kdvVerifiedAt: ex.kdvVerifiedAt,
        kdvNeedsReview: false,
        changed: false,
        reason: "unchanged",
      };
    }
    return {
      kdvRate: res.rate,
      kdvRateSource: "sector_default",
      kdvVerifiedAt: now,
      kdvNeedsReview: false,
      changed: true,
      reason: ex ? "updated_sector_default" : "new_sector_default",
    };
  }

  if (ex) {
    return {
      kdvRate: ex.kdvRate,
      kdvRateSource: ex.kdvRateSource,
      kdvVerifiedAt: ex.kdvVerifiedAt ?? null,
      kdvNeedsReview: ex.kdvRate == null,
      changed: false,
      reason: ex.kdvRate == null ? "unchanged_needs_review" : "unchanged",
    };
  }
  return {
    kdvRate: null,
    kdvRateSource: "manual",
    kdvVerifiedAt: null,
    kdvNeedsReview: true,
    changed: true,
    reason: "new_needs_review",
  };
}

/* ------------------------------------------------------------------ *
 * Ürün oranı: işletme varsayılanı + ürün bazlı özel oran
 * ------------------------------------------------------------------ */

/** Ürün için geçerli oran: özel oran (varsa) korunur, yoksa işletme oranı devralınır. */
export function resolveProductKdvRate(productRate: number | null | undefined, businessRate: number): number {
  if (productRate != null && isValidKdvRate(productRate)) return roundRate(productRate);
  return roundRate(businessRate);
}

/** Yeni/içe aktarılan ürün için oran planı: ürün özel oranı ezilmez; yoksa işletme oranı yazılır. */
export function planImportedProductKdv(input: {
  businessKdvRate: number;
  productRate?: number | null;
  productIncluded?: boolean | null;
}): { kdvRate: number; kdvIncluded: boolean; source: "product_override" | "business_default" } {
  const override = input.productRate != null && isValidKdvRate(input.productRate);
  return {
    kdvRate: override ? roundRate(input.productRate) : roundRate(input.businessKdvRate),
    kdvIncluded: input.productIncluded === true,
    source: override ? "product_override" : "business_default",
  };
}

/* ------------------------------------------------------------------ *
 * Kuruş hassasiyetli KDV matematiği
 * ------------------------------------------------------------------ */

const nonNegInt = (n: unknown) => Math.max(0, Math.round(Number(n ?? 0) || 0));

/** Tam sayı bölmede yarım yukarı yuvarlama (negatif olmayan değerler). */
function roundDiv(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round(numerator / denominator);
}

export type LineTax = {
  /** İndirim öncesi satır matrahı (KDV hariç). */
  grossMatrahCents: number;
  /** İndirim sonrası KDV hariç matrah. */
  matrahCents: number;
  /** KDV tutarı. */
  taxCents: number;
  /** KDV dahil toplam (indirim sonrası). */
  totalCents: number;
};

/**
 * Tek satır KDV hesabı (indirim payı düşülmüş hâliyle).
 *  - KDV hariç fiyat: matrah = brüt − indirim; KDV = matrah × oran / 100; toplam = matrah + KDV.
 *  - KDV dahil fiyat: toplam = brüt − indirim; matrah = toplam / (1 + oran/100); KDV = toplam − matrah.
 * Örnek: %10 hariç 100,00 → matrah 100,00 / KDV 10,00 / toplam 110,00.
 * Örnek: %20 dahil 120,00 → matrah 100,00 / KDV 20,00 / toplam 120,00.
 */
export function computeLineTax(input: {
  unitPriceCents: number;
  qty: number;
  rate: number;
  included?: boolean;
  /** Satıra düşen kampanya indirimi (kuruş; fiyatın dahil/hariç yapısına göre brütten düşer). */
  discountCents?: number;
}): LineTax {
  const qty = Math.max(1, Math.min(99, Math.round(Number(input.qty ?? 1) || 1)));
  const unit = nonNegInt(input.unitPriceCents);
  const gross = qty * unit;
  const bp = rateToBasisPoints(input.rate);
  const share = Math.min(gross, nonNegInt(input.discountCents));

  if (input.included) {
    const total = gross - share;
    const matrah = roundDiv(total * 10000, 10000 + bp);
    const tax = total - matrah;
    const grossMatrah = roundDiv(gross * 10000, 10000 + bp);
    return { grossMatrahCents: grossMatrah, matrahCents: matrah, taxCents: tax, totalCents: total };
  }
  const matrah = gross - share;
  const tax = roundDiv(matrah * bp, 10000);
  return { grossMatrahCents: gross, matrahCents: matrah, taxCents: tax, totalCents: matrah + tax };
}

/** Kuruşu "1234.56" biçimli NUMERIC(12,2) metnine çevirir (kayan nokta artığı olmadan). */
export function centsToAmount(cents: number): string {
  const v = Math.round(Number(cents ?? 0));
  const sign = v < 0 ? "-" : "";
  const abs = Math.abs(v);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return `${sign}${whole}.${String(frac).padStart(2, "0")}`;
}

/** Oranı NUMERIC(5,2) metnine çevirir ("10.00"). */
export function rateToAmount(rate: number): string {
  return roundRate(rate).toFixed(2);
}
