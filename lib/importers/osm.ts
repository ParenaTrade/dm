/**
 * Ücretsiz işletme toplayıcı — OpenStreetMap (Overpass API + Nominatim).
 *
 *  - Anahtar/ücret yok. ODbL lisansı: "© OpenStreetMap contributors" atfı gerekir.
 *  - Google Maps sayfaları KAZINMAZ (kullanım şartları yasaklar); veri OSM'den gelir.
 *  - Saf fonksiyonlar (sorgu üretimi + ayrıştırma) ağ gerektirmeden test edilir.
 */

export type ImportCategory = "restoran" | "kafe" | "market" | "pastane" | "firin" | "kuruyemis" | "sarkuteri";

export type ImportSector = "restoran" | "kafe" | "pastane" | "market";

export const IMPORT_CATEGORIES: Record<
  ImportCategory,
  { label: string; sector: ImportSector; filters: string[] }
> = {
  restoran: { label: "Restoran", sector: "restoran", filters: ['["amenity"~"^(restaurant|fast_food|food_court)$"]'] },
  kafe: { label: "Kafe", sector: "kafe", filters: ['["amenity"="cafe"]'] },
  market: { label: "Market", sector: "market", filters: ['["shop"~"^(supermarket|convenience|grocery|greengrocer)$"]'] },
  pastane: { label: "Pastane", sector: "pastane", filters: ['["shop"~"^(pastry|confectionery)$"]'] },
  firin: { label: "Fırın", sector: "pastane", filters: ['["shop"="bakery"]'] },
  kuruyemis: { label: "Kuruyemiş", sector: "market", filters: ['["shop"~"^(nuts|dried_fruit|spices)$"]'] },
  sarkuteri: { label: "Şarküteri", sector: "market", filters: ['["shop"~"^(deli|cheese)$"]'] },
};

export const ALL_IMPORT_CATEGORIES = Object.keys(IMPORT_CATEGORIES) as ImportCategory[];

export type AreaRef = { areaId: number | null; bbox: [number, number, number, number] | null; label: string };

export type OsmCandidate = {
  source: "osm";
  sourceId: string;
  sourceUrl: string;
  name: string;
  category: string;
  categoryKey: ImportCategory;
  sectorKey: ImportSector;
  address: string | null;
  district: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  website: string | null;
  openingHours: string | null;
  imageUrls: string[];
  raw: Record<string, string>;
};

type OsmElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

/** Overpass sorgusu: alan (relation id) veya bbox + seçilen kategoriler. */
export function buildOverpassQuery(area: AreaRef, cats: ImportCategory[], limit = 400): string {
  const picked = cats.filter((c) => c in IMPORT_CATEGORIES);
  if (!picked.length) throw new Error("En az bir kategori seçin.");
  const scope = area.areaId != null ? "(area.a)" : area.bbox ? `(${area.bbox.join(",")})` : "";
  if (!scope) throw new Error("Bölge çözülemedi.");
  const parts: string[] = [];
  for (const c of picked) {
    for (const f of IMPORT_CATEGORIES[c].filters) {
      // Yalnızca adı olan işletmeler: kullanıcıya gösterilebilir kayıt.
      parts.push(`nwr${f}["name"]${scope};`);
    }
  }
  const head = area.areaId != null ? `area(${3600000000 + area.areaId})->.a;\n` : "";
  return `[out:json][timeout:60];\n${head}(\n${parts.join("\n")}\n);\nout center tags ${Math.max(1, Math.min(limit, 1000))};`;
}

/** Etiketlerden kategori anahtarını bulur. */
export function categoryOf(tags: Record<string, string>): ImportCategory | null {
  const a = tags.amenity;
  const s = tags.shop;
  if (a === "restaurant" || a === "fast_food" || a === "food_court") return "restoran";
  if (a === "cafe") return "kafe";
  if (s === "supermarket" || s === "convenience" || s === "grocery" || s === "greengrocer") return "market";
  if (s === "pastry" || s === "confectionery") return "pastane";
  if (s === "bakery") return "firin";
  if (s === "nuts" || s === "dried_fruit" || s === "spices") return "kuruyemis";
  if (s === "deli" || s === "cheese") return "sarkuteri";
  return null;
}

function clean(v: unknown, max = 300): string | null {
  const s = String(v ?? "").replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
}

export function normalizePhone(v: unknown): string | null {
  const first = String(v ?? "").split(/[;,]/)[0];
  const digits = first.replace(/[^\d+]/g, "");
  if (digits.replace(/\D/g, "").length < 10) return null;
  return digits.slice(0, 20);
}

export function normalizeWebsite(v: unknown): string | null {
  let s = String(v ?? "").split(";")[0].trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) return null;
    return u.toString().slice(0, 300);
  } catch {
    return null;
  }
}

/** OSM `image` etiketi bir URL ise bağlantı olarak alınır (kopyalanmaz). */
function tagImages(tags: Record<string, string>): string[] {
  const out: string[] = [];
  for (const k of ["image", "image:0", "mapillary"]) {
    const v = tags[k];
    if (v && /^https?:\/\//i.test(v) && !out.includes(v) && k !== "mapillary") out.push(v.slice(0, 500));
  }
  const wc = tags.wikimedia_commons;
  if (wc && /^File:/i.test(wc)) {
    out.push(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(wc.replace(/^File:/i, ""))}`);
  }
  return out.slice(0, 5);
}

export function parseOverpass(json: unknown, fallback: { city?: string | null; district?: string | null } = {}): OsmCandidate[] {
  const els = ((json as { elements?: OsmElement[] })?.elements ?? []) as OsmElement[];
  const seen = new Set<string>();
  const out: OsmCandidate[] = [];
  for (const el of els) {
    const tags = el.tags ?? {};
    const name = clean(tags.name, 160);
    const key = categoryOf(tags);
    if (!name || !key) continue;
    const sourceId = `${el.type}/${el.id}`;
    if (seen.has(sourceId)) continue;
    seen.add(sourceId);
    const lat = el.lat ?? el.center?.lat ?? null;
    const lng = el.lon ?? el.center?.lon ?? null;
    const street = [tags["addr:street"], tags["addr:housenumber"]].filter(Boolean).join(" ");
    const address = clean([street, tags["addr:neighbourhood"] ?? tags["addr:suburb"]].filter(Boolean).join(", "), 300);
    out.push({
      source: "osm",
      sourceId,
      sourceUrl: `https://www.openstreetmap.org/${sourceId}`,
      name,
      category: IMPORT_CATEGORIES[key].label,
      categoryKey: key,
      sectorKey: IMPORT_CATEGORIES[key].sector,
      address,
      district: clean(tags["addr:district"] ?? tags["addr:subdistrict"] ?? fallback.district, 80),
      city: clean(tags["addr:city"] ?? tags["addr:province"] ?? fallback.city, 80),
      lat: typeof lat === "number" ? lat : null,
      lng: typeof lng === "number" ? lng : null,
      phone: normalizePhone(tags.phone ?? tags["contact:phone"]),
      website: normalizeWebsite(tags.website ?? tags["contact:website"]),
      openingHours: clean(tags.opening_hours, 200),
      imageUrls: tagImages(tags),
      raw: Object.fromEntries(Object.entries(tags).slice(0, 40).map(([k, v]) => [k, String(v).slice(0, 200)])),
    });
  }
  return out;
}

const UA = "DampingVar-Importer/1.0 (https://www.dampingvar.com.tr; admin import)";
const OVERPASS_MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

/** Şehir (+ilçe) → Overpass alan kimliği ve bbox (Nominatim, ücretsiz; 1 istek). */
export async function resolveArea(city: string, district?: string): Promise<AreaRef> {
  const q = [district, city, "Türkiye"].map((s) => String(s ?? "").trim()).filter(Boolean).join(", ");
  if (q.length < 4) throw new Error("Şehir girin.");
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=3&countrycodes=tr&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "tr" }, signal: AbortSignal.timeout(10000), cache: "no-store" });
  if (!res.ok) throw new Error(`Bölge aranamadı (Nominatim ${res.status}).`);
  const rows = (await res.json()) as Array<{ osm_type?: string; osm_id?: number; boundingbox?: string[]; display_name?: string; class?: string }>;
  const rel = rows.find((r) => r.osm_type === "relation" && r.osm_id);
  const pick = rel ?? rows[0];
  if (!pick) throw new Error("Bölge bulunamadı. Şehir/ilçe adını kontrol edin.");
  const bb = pick.boundingbox?.map(Number);
  const bbox = bb && bb.length === 4 && bb.every(Number.isFinite) ? ([bb[0], bb[2], bb[1], bb[3]] as [number, number, number, number]) : null;
  return { areaId: rel?.osm_id ?? null, bbox, label: pick.display_name ?? q };
}

export async function fetchOverpass(query: string): Promise<unknown> {
  let lastErr = "";
  for (const base of OVERPASS_MIRRORS) {
    try {
      const res = await fetch(base, {
        method: "POST",
        headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(70000),
        cache: "no-store",
      });
      if (res.ok) return await res.json();
      lastErr = `${base}: ${res.status}`;
    } catch (e) {
      lastErr = `${base}: ${e instanceof Error ? e.message : "hata"}`;
    }
  }
  throw new Error(`Overpass yanıt vermedi (${lastErr}). Birkaç dakika sonra tekrar deneyin veya bölgeyi daraltın.`);
}
