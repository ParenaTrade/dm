import "server-only";
/**
 * Adres → koordinat (OpenStreetMap Nominatim, erişilemezse yedek: Photon). Sunucuda çalışır; hata/zaman aşımında null döner.
 * Kullanım politikası gereği User-Agent gönderilir; sonuçlar kısa süre bellekte önbelleğe alınır.
 * Serbest yazılan "No:5, Daire:3, Kat:2" gibi ekler OSM eşleşmesini bozduğu için adres adım adım
 * sadeleştirilir; işletme konumu verilmişse sonuçlar o bölgeye yakın tercih edilir.
 */
import { validCoord } from "@/lib/geodist";

type Geo = { lat: number; lng: number };
type GeocodeOpts = {
  district?: string | null;
  city?: string | null;
  country?: string | null;
  /** Sonuçları bu noktanın çevresine yaklaştırır (işletme konumu). */
  near?: { lat: number; lng: number } | null;
};
type ProviderResult = { v: Geo | null; failed: boolean };

const cache = new Map<string, { at: number; ttl: number; v: Geo | null }>();
const TTL_OK = 10 * 60 * 1000;
const TTL_MISS = 60 * 1000;
const UA = "DampingVar/1.0 (https://www.dampingvar.com.tr)";

const cleanTR = (s: string) => s.trim().toLocaleLowerCase("tr-TR");

/** Kısaltmaları açar, kapı/kat/daire eklerini ve numarayı söker (cadde/sokak eşleşmesi için). */
export function simplifyAddress(address: string): string {
  const s = ` ${address.replace(/\s+/g, " ").trim()} `;
  return s
    .replace(/\bmah\.?\s/gi, "Mahallesi ")
    .replace(/\bsok\.?\s/gi, "Sokak ")
    .replace(/\bcad\.?\s/gi, "Caddesi ")
    .replace(/\bblv\.?\s/gi, "Bulvarı ")
    .replace(/\b(no|numara)\s*[:.]?\s*\d+[a-zğüşıöç]?(?:\s*[-/]\s*\d+[a-zğüşıöç]?)?/gi, " ")
    .replace(/\b(daire|kat|blok|blk|iç kapı|ic kapi|zemin|bodrum)\s*[:.]?\s*\d+[a-zğüşıöç]?/gi, " ")
    .replace(/\s+,/g, ",")
    .replace(/,(\s*,)+/g, ",")
    .replace(/\s+/g, " ")
    .replace(/^[,\s]+|[,\s]+$/g, "")
    .trim();
}

function buildQueries(address: string, opts: GeocodeOpts): string[] {
  const raw = address.replace(/\s+/g, " ").trim();
  const simple = simplifyAddress(raw) || raw;
  const dist = String(opts.district ?? "").replace(/\s+/g, " ").trim();
  const city = String(opts.city ?? "").replace(/\s+/g, " ").trim();
  const withParts = (base: string, parts: string[]) => {
    const out = [base];
    for (const p of parts) {
      if (!p) continue;
      const low = cleanTR(p);
      if (out.some((x) => cleanTR(x).includes(low))) continue;
      out.push(p);
    }
    return out.join(", ");
  };
  const list = [withParts(simple, [dist, city]), withParts(simple, [city]), simple, raw];
  return [...new Set(list.filter((q) => q.length >= 5))].slice(0, 4);
}

async function nominatim(q: string, opts: GeocodeOpts): Promise<ProviderResult> {
  const cc = (opts.country ?? "").toLowerCase() === "ge" ? "ge" : "tr,ge";
  let url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=${cc}&q=${encodeURIComponent(q)}`;
  const near = opts.near;
  if (near && validCoord(near.lat, near.lng)) {
    const d = 0.75;
    const box = [near.lng - d, near.lat + d, near.lng + d, near.lat - d].map((n) => n.toFixed(4)).join(",");
    url += `&viewbox=${box}&bounded=0`;
  }
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, "Accept-Language": "tr,en" },
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (!res.ok) return { v: null, failed: res.status === 429 || res.status >= 500 };
    const j = (await res.json()) as Array<{ lat?: string; lon?: string }>;
    const lat = Number(j?.[0]?.lat);
    const lng = Number(j?.[0]?.lon);
    return { v: validCoord(lat, lng) ? { lat, lng } : null, failed: false };
  } catch {
    return { v: null, failed: true };
  }
}

async function photon(q: string, opts: GeocodeOpts): Promise<ProviderResult> {
  let url = `https://photon.komoot.io/api/?limit=1&q=${encodeURIComponent(q)}`;
  const near = opts.near;
  if (near && validCoord(near.lat, near.lng)) url += `&lat=${near.lat.toFixed(4)}&lon=${near.lng.toFixed(4)}`;
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(5000), cache: "no-store" });
    if (!res.ok) return { v: null, failed: res.status === 429 || res.status >= 500 };
    const j = (await res.json()) as { features?: Array<{ geometry?: { coordinates?: [number, number] } }> };
    const c = j?.features?.[0]?.geometry?.coordinates;
    const lng = Number(c?.[0]);
    const lat = Number(c?.[1]);
    if (validCoord(lat, lng)) return { v: { lat, lng }, failed: false };
    // Koordinatı olmayan (şehir/bölge düzeyi) sonuç adres doğrulaması için kullanılmaz.
    return { v: null, failed: false };
  } catch {
    return { v: null, failed: true };
  }
}

export async function geocodeAddress(address: string, opts: GeocodeOpts = {}): Promise<Geo | null> {
  const raw = String(address ?? "").replace(/\s+/g, " ").trim();
  if (raw.length < 5) return null;
  const queries = buildQueries(raw, opts);
  if (!queries.length) return null;
  const near = opts.near && validCoord(opts.near.lat, opts.near.lng) ? `${opts.near.lat.toFixed(2)},${opts.near.lng.toFixed(2)}` : "";
  const key = `${cleanTR(queries[0])}|${cleanTR(String(opts.country ?? ""))}|${near}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.v;

  let v: Geo | null = null;
  let unavailable = false;
  for (const q of queries) {
    const r = await nominatim(q, opts);
    if (r.v) { v = r.v; break; }
    // Nominatim erişilemiyor / sınırlandıysa kalan sorguları zorlamadan yedek sağlayıcıya geç.
    if (r.failed) { unavailable = true; break; }
  }
  if (!v && unavailable) {
    for (const q of queries.slice(0, 2)) {
      const r = await photon(q, opts);
      if (r.v) { v = r.v; break; }
    }
  }
  if (v) {
    if (cache.size >= 500) cache.clear();
    cache.set(key, { at: Date.now(), ttl: TTL_OK, v });
  } else if (!unavailable && cache.size < 500) {
    cache.set(key, { at: Date.now(), ttl: TTL_MISS, v: null });
  }
  return v;
}
