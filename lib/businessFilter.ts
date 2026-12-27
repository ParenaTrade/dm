/**
 * İşletme keşfi için saf yardımcılar (istemci + sunucu + test güvenli; React/Next/Supabase içe aktarmaz).
 * Konum hiyerarşisi Ülke → İl → İlçe → Semt → Mahalle; seçenekler YALNIZCA gerçek işletme verisinden türetilir.
 */
import { haversineKm, validCoord } from "./geodist";
import { businessZone, isOpenNow, type HourRow } from "./money";

export type GeoPos = { lat: number; lng: number };

export type BusinessLocation = {
  id?: string;
  slug: string;
  name: string;
  category: string;
  subCategory?: string | null;
  description?: string | null;
  country: string;
  city: string;
  district: string;
  quarter?: string | null;
  neighborhood?: string | null;
  lat: number | null;
  lng: number | null;
  rating: number;
  reviewCount: number;
  verified: boolean;
  featured: boolean;
  createdAt?: Date | string;
};

export type LocationSelection = {
  country: string;
  city: string;
  district: string;
  quarter: string;
  neighborhood: string;
};

export const EMPTY_LOCATION: LocationSelection = { country: "", city: "", district: "", quarter: "", neighborhood: "" };

export type LocationOptions = {
  countries: string[];
  cities: string[];
  districts: string[];
  quarters: string[];
  neighborhoods: string[];
};

const clean = (v: string | null | undefined) => (v ?? "").trim();
const trCompare = (a: string, b: string) => a.localeCompare(b, "tr");
const uniqSorted = (vals: (string | null | undefined)[]) =>
  [...new Set(vals.map(clean).filter(Boolean))].sort(trCompare);

/** Ülke kodu → görünen ad (bilinmeyen değer olduğu gibi döner). */
export function countryLabel(code: string | null | undefined): string {
  const c = clean(code).toUpperCase();
  if (c === "TR") return "Türkiye";
  if (c === "GE") return "Gürcistan";
  return clean(code);
}

/** Birbirine bağlı (chained) konum seçenekleri: üst seçim alt listeyi daraltır. */
export function locationOptions(items: BusinessLocation[], sel: LocationSelection): LocationOptions {
  const inCountry = items.filter((b) => !sel.country || clean(b.country) === sel.country);
  const inCity = inCountry.filter((b) => !sel.city || clean(b.city) === sel.city);
  const inDistrict = inCity.filter((b) => !sel.district || clean(b.district) === sel.district);
  const inQuarter = inDistrict.filter((b) => !sel.quarter || clean(b.quarter) === sel.quarter);
  return {
    countries: uniqSorted(items.map((b) => b.country)),
    cities: uniqSorted(inCountry.map((b) => b.city)),
    districts: uniqSorted(inCity.map((b) => b.district)),
    quarters: uniqSorted(inDistrict.map((b) => b.quarter)),
    neighborhoods: uniqSorted(inQuarter.map((b) => b.neighborhood)),
  };
}

export function matchesLocation(b: BusinessLocation, sel: LocationSelection): boolean {
  if (sel.country && clean(b.country) !== sel.country) return false;
  if (sel.city && clean(b.city) !== sel.city) return false;
  if (sel.district && clean(b.district) !== sel.district) return false;
  if (sel.quarter && clean(b.quarter) !== sel.quarter) return false;
  if (sel.neighborhood && clean(b.neighborhood) !== sel.neighborhood) return false;
  return true;
}

const fold = (s: string) =>
  s
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/â/g, "a")
    .replace(/î/g, "i")
    .replace(/û/g, "u");

/** İşletme adı, kategori, konum ve açıklama üzerinde Türkçe uyumlu arama. */
export function matchesBusinessText(b: BusinessLocation, q: string): boolean {
  const needle = fold(q.trim());
  if (!needle) return true;
  const hay = fold(
    [
      b.name,
      b.category,
      b.subCategory ?? "",
      clean(b.country),
      countryLabel(b.country),
      b.city,
      b.district,
      b.quarter ?? "",
      b.neighborhood ?? "",
      b.description ?? "",
    ].join(" "),
  );
  return hay.includes(needle);
}

export function matchesCategory(b: BusinessLocation, category: string): boolean {
  if (!category) return true;
  return b.category === category || (b.subCategory ?? "") === category;
}

export type BusinessSort = "distance" | "popular" | "rating";

/** Gerçek etkileşim + doğrulama + öne çıkma + puan: sahte veri üretilmez. */
export function popularityScore(b: BusinessLocation, viewCount = 0): number {
  return (
    (b.featured ? 1000 : 0) +
    (b.verified ? 100 : 0) +
    Math.max(0, b.rating) * 10 +
    Math.min(Math.max(0, b.reviewCount), 50) * 2 +
    Math.min(Math.max(0, viewCount), 100)
  );
}

export function comparePopular(a: BusinessLocation, b: BusinessLocation, viewCounts?: Record<string, number>): number {
  const ka = a.id ? (viewCounts?.[a.id] ?? 0) : 0;
  const kb = b.id ? (viewCounts?.[b.id] ?? 0) : 0;
  return popularityScore(b, kb) - popularityScore(a, ka) || b.rating - a.rating || b.reviewCount - a.reviewCount;
}

export function hasCoord(b: { lat: number | null; lng: number | null }): b is { lat: number; lng: number } {
  return validCoord(b.lat, b.lng);
}

/** İşletmeye seçili konumdan uzaklık (km); koordinat yoksa null. */
export function distanceTo(b: { lat: number | null; lng: number | null }, pos: GeoPos | null): number | null {
  if (!pos || !hasCoord(b)) return null;
  return haversineKm(pos, b);
}

/**
 * Sıralama: distance (yakından uzağa; koordinatsızlar sona, popülerlikle), popular, rating.
 * Konum yokken "distance" isteği popülerliğe düşer.
 */
export function sortBusinesses<T extends BusinessLocation>(
  items: T[],
  sort: BusinessSort,
  pos: GeoPos | null,
  viewCounts?: Record<string, number>,
  now?: Date,
): T[] {
  const list = [...items];
  if (sort === "rating") return list.sort((a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount || trCompare(a.name, b.name));
  if (sort === "distance" && !pos) return list.sort((a, b) => comparePopular(a, b, viewCounts));
  if (sort === "popular") return list.sort((a, b) => comparePopular(a, b, viewCounts));
  void now;
  const withDist = list.map((b) => ({ b, d: distanceTo(b, pos) }));
  withDist.sort((x, y) => {
    if (x.d != null && y.d != null) return x.d - y.d;
    if (x.d != null) return -1;
    if (y.d != null) return 1;
    return comparePopular(x.b, y.b, viewCounts);
  });
  return withDist.map((x) => x.b);
}

/** Çalışma saatleri varsa açık/kapalı, yoksa null (bilinmiyor). */
export function isBusinessOpen(
  hours: HourRow[] | undefined,
  country: string | null | undefined,
  now: Date = new Date(),
): boolean | null {
  if (!hours || hours.length === 0) return null;
  return isOpenNow(hours, now, businessZone(country));
}

/** "Mahalle, Semt, İlçe, İl" (küçükten büyüğe; boş alanlar atlanır). */
export function locationChain(b: {
  neighborhood?: string | null;
  quarter?: string | null;
  district?: string | null;
  city?: string | null;
}): string {
  return [b.neighborhood, b.quarter, b.district, b.city].map(clean).filter(Boolean).join(", ");
}

/** Mesafe etiketi: <1 km için metre, <10 km için tek ondalık, üzeri tam km. */
export function formatDistanceKm(km: number): string {
  return km < 1
    ? `${Math.max(50, Math.round(km * 10) * 100)} m`
    : `${km < 10 ? km.toFixed(1).replace(".", ",") : Math.round(km)} km`;
}

/** Dış bağlantı için güvenli adres: http(s) yoksa https:// ekler; boş/geçersizse null. */
export function externalUrl(raw: string | null | undefined): string | null {
  const v = clean(raw);
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  if (/^\/\//.test(v)) return `https:${v}`;
  return `https://${v}`;
}
