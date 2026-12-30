/**
 * FAZ 6 — Veri katmanı ortak tipleri (Drizzle bağımlılığı OLMADAN).
 *
 * Bu tipler eski Drizzle `$inferSelect` çıktılarıyla yapısal olarak aynıdır;
 * Supabase katmanı (lib/data/supabase.ts) aynı sözleşmeye döner, böylece
 * bileşenler ve sayfalar değişmez.
 */

export type BusinessRow = {
  id: string;
  slug: string;
  name: string;
  category: string;
  subCategory: string | null;
  sectorKey: string;
  district: string;
  city: string;
  /** Semt (ilçe altı) — isteğe bağlı; yalnızca gerçek veri varsa dolu. */
  quarter: string | null;
  /** Mahalle (semt altı) — isteğe bağlı; yalnızca gerçek veri varsa dolu. */
  neighborhood: string | null;
  address: string;
  lat: number | null;
  lng: number | null;
  deliveryRadiusKm: number | null;
  phone: string | null;
  whatsapp: string | null;
  website: string | null;
  instagram: string | null;
  description: string | null;
  story: string | null;
  logoText: string | null;
  coverImage: string | null;
  planCode: string;
  currency: string;
  country: string;
  rating: number;
  reviewCount: number;
  verified: boolean;
  featured: boolean;
  createdAt: Date;
  /** FAZ 12C — sipariş modları (işaretlenenler açık; varsayılan kapalı). */
  modeGelAl: boolean;
  modePaketServis: boolean;
  modeRezerve: boolean;
  /** FAZ 12C — "sipariş alıyorum" anahtarı (yoğunlukta durdurma). */
  acceptingOrders: boolean;
  /** FAZ 12C — sipariş fişi otomatik yazdırma. */
  orderAutoprint: boolean;
  /** FAZ 12C/13 — işletme varsayılan KDV oranı (%). null = inceleme bekliyor (oran atanmadı). */
  kdvRate: number | null;
  /** FAZ 13 — oranın kaynağı: sektör varsayılanı / yönetici / manuel. */
  kdvRateSource: "sector_default" | "admin" | "manual" | null;
  /** FAZ 13 — oranın son doğrulandığı an (ISO). */
  kdvVerifiedAt: string | null;
  /** FAZ 13 — sektör eşleşmedi, yönetici incelemesi gerekli. */
  kdvNeedsReview: boolean;
};

export type CampaignCard = {
  id: string;
  slug: string | null;
  code: string;
  title: string;
  description: string | null;
  type: string;
  discountPercent: number;
  discountAmountCents: number;
  minBasketCents: number;
  currency: string;
  startsAt: string | null;
  endsAt: string | null;
  timeStart: string | null;
  timeEnd: string | null;
  status: string;
  moderationStatus: string;
  /** FAZ 12B — kampanya kapsamı (eski tekli alan; yeni kod serviceModes kullanır). */
  serviceMode: string;
  /** FAZ 12C-3 — ÇOKLU sipariş tipi kapsamı (gel-al / rezerve / paket servis). */
  serviceModes: string[];
  /** FAZ 12C-3 — ödeme kapsamı (CASH_DOOR / CARD_DOOR; tek ise "nakite/karta özel"). */
  paymentScope: string[];
  isSponsored: boolean;
  imageUrl: string | null;
  qrEnabled: boolean;
  businessId: string;
  businessName: string;
  businessSlug: string;
  district: string;
  city: string;
  country: string;
  quarter: string | null;
  neighborhood: string | null;
  category: string;
  sectorKey: string;
  rating: number;
  reviewCount: number;
  coverImage: string | null;
  verified: boolean;
};

export type OfferCard = {
  id: string; slug: string; merchant: string; title: string; description: string | null;
  category: string; country: string; currency: string;
  priceCents: number | null; priceVerified: boolean;
  imageUrl: string | null; destinationUrl: string; disclosure: string;
  terms: string | null; exclusions: string[]; commissionTerms: string | null;
  startsAt: string | null; endsAt: string | null; lastUpdated: string | null;
  status: string; isSponsored: boolean; isSample: boolean; clicks: number; impressions: number;
  networkName: string | null; networkStatus: string | null;
  brand: string; videoUrl: string | null; integrationType: string;
  commissionRatePercent: number | null; cookieDays: number | null;
};

/** Online fırsatlar mega menüsü: kategori → markalar. */
export type OfferMenu = {
  categories: { category: string; n: number; brands: { brand: string; n: number }[] }[];
  featured: { slug: string; title: string; brand: string }[];
};

/** Fiyatlandırma sayfası: paket satırları (camelCase). */
export type PackageRow = {
  id: string;
  code: string;
  name: string;
  priceMonthlyCents: number;
  features: string[];
  aiQuotaMonthly: number;
  /** Paket yenilenince tanımlı aylık sipariş kotası. null = tanımsız (sınırsız). */
  orderQuotaMonthly: number | null;
  /** Kota bitince eklenen sipariş bakiyesinin birim fiyatı (kuruş). null = bakiye eklenemez. */
  orderUnitPriceCents: number | null;
  /** Bakiye ekleme: en az bu adet ve katları. */
  orderTopupMinQty: number;
  active: boolean;
};

/** Fiyatlandırma sayfası: hizmet bedeli kuralları (camelCase). */
export type FeeRuleRow = {
  id: string;
  serviceType: string;
  packageCode: string | null;
  kind: string;
  amountCents: number;
  rate: number;
  calculationBase: string;
  currency: string;
  active: boolean;
};
