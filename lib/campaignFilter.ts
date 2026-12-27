/**
 * Kampanya listesi filtre sabitleri ve URL parametresi çözümlemesi.
 * Sunucu (app/kampanyalar/page.tsx) ve istemci (components/discovery.tsx) tarafından ortak kullanılır;
 * bu yüzden "use client" içermez.
 */
export type CampTypeOption = { key: string; tr: string; en: string };
export type ValidityOption = { key: string; tr: string; en: string };

export const CAMP_TYPES: CampTypeOption[] = [
  { key: "PERCENT", tr: "Yüzde indirim", en: "Percentage off" },
  { key: "FIXED", tr: "Sabit tutar indirim", en: "Fixed amount off" },
  { key: "PRODUCT", tr: "Ürün indirimi", en: "Product discount" },
  { key: "HOUR", tr: "Saat bazlı", en: "Hour based" },
  { key: "DAY", tr: "Gün bazlı", en: "Day based" },
  { key: "FIRST", tr: "İlk kullanım", en: "First use" },
  { key: "RETURN", tr: "Tekrar gelen müşteri", en: "Returning customer" },
  { key: "QR_ONLY", tr: "Sadece QR", en: "QR only" },
];

export const VALIDITY_OPTIONS: ValidityOption[] = [
  { key: "", tr: "Tümü", en: "All" },
  { key: "7", tr: "7 gün içinde bitenler", en: "Ending in 7 days" },
  { key: "30", tr: "30 gün içinde bitenler", en: "Ending in 30 days" },
  { key: "open", tr: "Süresiz kampanyalar", en: "No end date" },
];

export type CampInitial = {
  initialQuery: string;
  initialCategory: string;
  initialCity: string;
  initialDistrict: string;
  initialQuarter: string;
  initialNeighborhood: string;
  initialType: string;
  initialValidity: string;
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

/** URL arama parametrelerinden kampanya filtrelerinin başlangıç değerlerini çıkarır (bilinmeyen tür/geçerlilik yok sayılır). */
export function campInitialFromParams(sp: Record<string, string | string[] | undefined>): CampInitial {
  const type = first(sp.tur).toUpperCase();
  const validity = first(sp.gecerlilik);
  return {
    initialQuery: first(sp.q),
    initialCategory: first(sp.kategori),
    initialCity: first(sp.sehir) || first(sp.il),
    initialDistrict: first(sp.ilce),
    initialQuarter: first(sp.semt),
    initialNeighborhood: first(sp.mahalle),
    initialType: CAMP_TYPES.some((x) => x.key === type) ? type : "",
    initialValidity: VALIDITY_OPTIONS.some((x) => x.key === validity) ? validity : "",
  };
}
