/**
 * Ücretsiz restoran/menü toplayıcı — TGO Yemek (tgoyemek.com) restoran sayfaları.
 *
 *  - Anahtar/ücret/abonelik yok; kendi sunucumuzda `fetch` + Cheerio ile çalışır.
 *  - Sayfalar sunucu tarafında render edilir; menü, Next.js flight verisindeki
 *    `sections` dizisinden (ad + fiyat + açıklama + görsel) okunur, restoran
 *    bilgileri JSON-LD / `info` nesnesinden alınır. Headless tarayıcı gerekmez.
 *  - robots.txt kontrol edilir; 404/engel durumunda açık hata verilir, engel aşılmaz.
 *  - Sayfada olmayan alan (telefon, web sitesi...) tahmin edilmez; boş bırakılır.
 *  - Saf fonksiyonlar (URL + HTML ayrıştırma) ağ gerektirmeden test edilir.
 */
import * as cheerio from "cheerio";
import { parseTgoDom } from "./tgo-dom";
import { robotsAllows } from "./html";

export type TgoMenuItem = {
  id: string;
  name: string;
  description: string | null;
  price: number | null;
  priceText: string | null;
  imageUrl: string | null;
  active: boolean;
};
export type TgoMenuCategory = { name: string; products: TgoMenuItem[] };
export type TgoMenu = { categories: TgoMenuCategory[]; productCount: number };

export type TgoCandidate = {
  source: "tgo";
  sourceId: string;
  sourceUrl: string;
  name: string;
  category: string;
  sectorKey: "restoran";
  address: string | null;
  district: string | null;
  city: string | null;
  quarter: null;
  neighborhood: string | null;
  lat: number | null;
  lng: number | null;
  phone: null;
  website: null;
  openingHours: string | null;
  imageUrls: string[];
  menu: TgoMenu;
  raw: Record<string, unknown>;
};

export class TgoError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Yalnızca tgoyemek.com/restoranlar/<numara> adreslerini kabul eder. */
export function parseTgoUrl(input: string): { id: string; url: string } {
  let raw = String(input ?? "").trim();
  if (!raw) throw new TgoError(400, "TGO Yemek restoran adresi girin.");
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new TgoError(400, "Geçersiz adres. Örnek: https://tgoyemek.com/restoranlar/128402");
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (host !== "tgoyemek.com") {
    throw new TgoError(400, "Yalnızca tgoyemek.com restoran sayfaları desteklenir (örn. https://tgoyemek.com/restoranlar/128402).");
  }
  const m = /^\/restoranlar\/(\d{1,12})\/?$/.exec(u.pathname);
  if (!m) {
    throw new TgoError(400, "Adres bir restoran sayfası olmalı: https://tgoyemek.com/restoranlar/<numara>");
  }
  return { id: m[1], url: `https://tgoyemek.com/restoranlar/${m[1]}` };
}

function clean(v: unknown, max = 300): string | null {
  const s = String(v ?? "").replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
}

function httpUrl(v: unknown, base?: string): string | null {
  const s = clean(v, 600);
  if (!s) return null;
  try {
    const u = new URL(s, base);
    return /^https?:$/.test(u.protocol) ? u.toString().slice(0, 500) : null;
  } catch {
    return null;
  }
}

function firstString(v: unknown): string | null {
  if (typeof v === "string") return clean(v, 160);
  if (Array.isArray(v)) {
    for (const x of v) {
      if (typeof x === "string" && x.trim()) return clean(x, 160);
    }
  }
  return null;
}

function num(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** "..., Beşiktaş/İstanbul" → ilçe + il. Desen tutmazsa ikisi de boş kalır (tahmin yok). */
export function splitTrAddress(address: string | null): { district: string | null; city: string | null } {
  if (!address) return { district: null, city: null };
  const parts = address.split(",").map((s) => s.trim()).filter(Boolean);
  const last = parts[parts.length - 1] ?? "";
  const m = /^([^/]{2,60})\s*\/\s*([^/]{2,60})$/.exec(last);
  if (!m) return { district: null, city: null };
  return { district: m[1].trim(), city: m[2].trim() };
}

/** `text[start]` bir '[' veya '{' olmalı; dengeli JSON bloğunu döndürür. */
export function balancedJson(text: string, start: number): string | null {
  const open = text[start];
  if (open !== "[" && open !== "{") return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "[" || ch === "{") depth++;
    else if (ch === "]" || ch === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

/** Next.js flight (self.__next_f.push) parçalarını birleştirir. */
export function extractFlight(html: string): string {
  let out = "";
  const re = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    try {
      out += JSON.parse(`"${m[1]}"`) as string;
    } catch {
      /* bozuk parça atlanır */
    }
  }
  return out;
}

/** Flight içinde `"key":{...}` veya `"key":[...]` bloğunu bulur; predicate sağlanan ilk bloğu döndürür. */
export function findFlightBlock(flight: string, key: string, open: "{" | "[", ok: (v: unknown) => boolean): unknown | null {
  const marker = `"${key}":${open}`;
  let from = 0;
  for (let guard = 0; guard < 20; guard++) {
    const i = flight.indexOf(marker, from);
    if (i < 0) return null;
    const json = balancedJson(flight, i + marker.length - 1);
    if (json) {
      try {
        const val: unknown = JSON.parse(json);
        if (ok(val)) return val;
      } catch {
        /* sonraki eşleşme denenir */
      }
    }
    from = i + marker.length;
  }
  return null;
}

const DAY_ORDER: Array<[RegExp, string, number]> = [
  [/^monday$/i, "Pzt", 0], [/^tuesday$/i, "Sal", 1], [/^wednesday$/i, "Çar", 2], [/^thursday$/i, "Per", 3],
  [/^friday$/i, "Cum", 4], [/^saturday$/i, "Cmt", 5], [/^sunday$/i, "Paz", 6],
];

function openingHoursFromLd(spec: unknown): string | null {
  const list = Array.isArray(spec) ? spec : spec ? [spec] : [];
  const parts: string[] = [];
  for (const raw of list) {
    const o = raw as Record<string, unknown>;
    const opens = clean(o.opens, 10);
    const closes = clean(o.closes, 10);
    if (!opens || !closes) continue;
    const days = (Array.isArray(o.dayOfWeek) ? o.dayOfWeek : [o.dayOfWeek]).map(String);
    const labels: string[] = [];
    for (const [re, tr] of DAY_ORDER) if (days.some((d) => re.test(d.replace(/^https?:\/\/schema\.org\//i, "")))) labels.push(tr);
    parts.push(`${labels.length ? labels.join(",") : "Günler"} ${opens}-${closes}`);
  }
  return parts.length ? clean(parts.join("; "), 200) : null;
}

type LdObj = Record<string, unknown>;
type InfoLike = {
  id?: unknown;
  name?: unknown;
  imageUrl?: unknown;
  kitchens?: Array<{ name?: unknown }>;
  score?: { overall?: unknown; ratingText?: unknown };
  workingHours?: unknown;
  location?: { address?: unknown; neighborhoodName?: unknown; point?: unknown };
  commentCount?: unknown;
  status?: unknown;
};

type RawSection = { name?: unknown; slug?: unknown; products?: unknown };

/** Menü bölümlerini (featured vitrin hariç) tekilleştirilmiş ürünlerle döndürür. */
export function buildMenu(sectionsRaw: unknown): TgoMenu {
  const sections = Array.isArray(sectionsRaw) ? (sectionsRaw as RawSection[]) : [];
  const categories: TgoMenuCategory[] = [];
  const seen = new Set<string>();
  for (const sec of sections) {
    if (!sec || typeof sec !== "object") continue;
    const secName = clean(sec.name, 120);
    if (!secName) continue;
    const slug = String(sec.slug ?? "");
    if (slug === "bu-restoranin-en-sevilenleri" || /en sevilenleri$/i.test(secName.toLocaleLowerCase("tr-TR"))) continue;
    const items: TgoMenuItem[] = [];
    for (const raw of Array.isArray(sec.products) ? (sec.products as Array<Record<string, unknown>>) : []) {
      const id = clean(raw?.id, 40);
      const name = clean(raw?.name, 200);
      if (!id || !name || seen.has(id)) continue;
      seen.add(id);
      const priceObj = (raw.price && typeof raw.price === "object" ? raw.price : {}) as Record<string, unknown>;
      const sale = num(priceObj.salePrice);
      items.push({
        id,
        name,
        description: clean(raw.description, 600),
        price: sale,
        priceText: sale != null ? `${sale} TL` : null,
        imageUrl: httpUrl(raw.imageUrl),
        active: raw.active !== false,
      });
    }
    if (items.length) categories.push({ name: secName, products: items });
  }
  return { categories, productCount: seen.size };
}

function readJsonLd($: cheerio.CheerioAPI): LdObj[] {
  const out: LdObj[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const parsed: unknown = JSON.parse($(el).text() || "");
      const walk = (n: unknown) => {
        if (Array.isArray(n)) return n.forEach(walk);
        if (n && typeof n === "object") {
          const o = n as LdObj;
          out.push(o);
          if (o["@graph"]) walk(o["@graph"]);
        }
      };
      walk(parsed);
    } catch {
      /* bozuk JSON-LD atlanır */
    }
  });
  return out;
}

/** TGO restoran sayfası HTML'ini ayrıştırır (saf fonksiyon). */
export function parseTgoHtml(html: string, pageUrl: string): TgoCandidate {
  const { id: urlId, url } = parseTgoUrl(pageUrl);
  const $ = cheerio.load(html);
  const lds = readJsonLd($);
  const ldRest =
    lds.find((o) => /Restaurant|FoodEstablishment|LocalBusiness|Bakery|CafeOrCoffeeShop/i.test(JSON.stringify(o["@type"] ?? ""))) ??
    lds.find((o) => typeof o.name === "string" && o.address) ??
    null;

  const flight = extractFlight(html);
  const info = findFlightBlock(
    flight, "info", "{",
    (v) => !!v && typeof v === "object" && (typeof (v as InfoLike).name === "string" || !!(v as InfoLike).location),
  ) as InfoLike | null;
  const sections = findFlightBlock(
    flight, "sections", "[",
    (v) => Array.isArray(v) && v.some((s) => !!s && typeof s === "object" && Array.isArray((s as RawSection).products)),
  );

  // Ad yalnızca sayfanın yapısal verisinden (JSON-LD restoran nesnesi veya flight `info`) alınır;
  // genel <title> yedeği kullanılmaz (boş/engel sayfası "restoran" sanılmasın).
  const name = clean(ldRest?.name, 160) ?? clean(info?.name, 160);
  if (!name) {
    throw new TgoError(422, "TGO sayfasında restoran bilgisi bulunamadı (sayfa değişmiş veya erişim engellenmiş olabilir). Farklı bir kaynak deneyin.");
  }

  const addrObj = (ldRest?.address && typeof ldRest.address === "object" ? ldRest.address : {}) as Record<string, unknown>;
  const rawAddress =
    clean(addrObj.streetAddress, 300) ?? clean(info?.location?.address, 300) ?? null;
  const { district, city } = splitTrAddress(rawAddress);

  const geo = (ldRest?.geo && typeof ldRest.geo === "object" ? ldRest.geo : {}) as Record<string, unknown>;
  let lat = num(geo.latitude);
  let lng = num(geo.longitude);
  if ((lat == null || lng == null) && typeof info?.location?.point === "string") {
    const [pLat, pLng] = info.location.point.split(",").map((s) => num(s));
    if (lat == null) lat = pLat ?? null;
    if (lng == null) lng = pLng ?? null;
  }

  const ratingAgg = (ldRest?.aggregateRating && typeof ldRest.aggregateRating === "object" ? ldRest.aggregateRating : {}) as Record<string, unknown>;
  const rating = num(ratingAgg.ratingValue) ?? num(info?.score?.overall);
  const ratingCount =
    num(ratingAgg.ratingCount) ??
    (typeof info?.score?.ratingText === "string" ? num(info.score.ratingText.replace(/[^\d]/g, "")) : null);

  const kitchen = clean(info?.kitchens?.[0]?.name, 80) ?? firstString(ldRest?.servesCuisine) ?? "Restoran";
  const neighborhood = clean(info?.location?.neighborhoodName, 80);
  const openingHours = clean(info?.workingHours, 200) ?? openingHoursFromLd(ldRest?.openingHoursSpecification);

  const imageUrls: string[] = [];
  const addImg = (v: unknown) => {
    const u = httpUrl(v, url);
    if (u && !imageUrls.includes(u)) imageUrls.push(u);
  };
  addImg(info?.imageUrl);
  addImg($('meta[property="og:image"]').attr("content"));
  const ldImage = ldRest?.image;
  if (Array.isArray(ldImage)) ldImage.forEach(addImg);
  else addImg(ldImage);

  let menu = buildMenu(sections);
  if (!menu.productCount) menu = parseTgoDom($);

  return {
    source: "tgo",
    sourceId: urlId,
    sourceUrl: url,
    name,
    category: kitchen,
    sectorKey: "restoran",
    address: rawAddress,
    district,
    city,
    quarter: null,
    neighborhood,
    lat,
    lng,
    phone: null,
    website: null,
    openingHours,
    imageUrls: imageUrls.slice(0, 5),
    menu,
    raw: {
      platform: "tgoyemek.com",
      restaurantId: urlId,
      status: clean(info?.status, 20),
      kitchen,
      rating: rating ?? null,
      ratingCount: ratingCount ?? null,
      commentCount: num(info?.commentCount) ?? null,
      workingHours: openingHours,
      neighborhoodName: neighborhood,
      addressRaw: rawAddress,
      priceRange: clean(ldRest?.priceRange, 20),
      menuCategories: menu.categories.length,
      productCount: menu.productCount,
    },
  };
}

const UA = "DampingVar-Importer/1.0 (https://www.dampingvar.com.tr; admin import)";
const MIN_INTERVAL_MS = 4000;
const MAX_BYTES = 2_500_000;

let lastFetchAt = 0;
let robotsCache: { at: number; text: string } | null = null;

async function readCapped(res: Response, maxBytes: number): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return (await res.text()).slice(0, maxBytes);
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < maxBytes) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    total += value.length;
  }
  if (total >= maxBytes) await reader.cancel().catch(() => undefined);
  return new TextDecoder("utf-8").decode(Buffer.concat(chunks.map((c) => Buffer.from(c))));
}

async function robotsFor(): Promise<string> {
  if (robotsCache && Date.now() - robotsCache.at < 10 * 60_000) return robotsCache.text;
  const res = await fetch("https://tgoyemek.com/robots.txt", {
    headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000), cache: "no-store",
  });
  if (!res.ok) return "";
  const text = (await res.text()).slice(0, 100_000);
  robotsCache = { at: Date.now(), text };
  return text;
}

/** Tek restoran sayfasını nazik sınırlarla (UA, robots, boyut, zaman aşımı, 4 sn aralık) çeker ve ayrıştırır. */
export async function fetchTgoRestaurant(input: string): Promise<{ candidate: TgoCandidate; bytes: number; durationMs: number }> {
  const { url } = parseTgoUrl(input);
  if (Date.now() - lastFetchAt < MIN_INTERVAL_MS) {
    throw new TgoError(429, "Çok sık istek. Birkaç saniye bekleyip tekrar deneyin (kaynak sayfa yükünü korur).");
  }
  lastFetchAt = Date.now();
  const started = Date.now();

  let robots = "";
  try { robots = await robotsFor(); } catch { robots = ""; }
  if (robots && !robotsAllows(robots, new URL(url).pathname)) {
    throw new TgoError(403, "tgoyemek.com robots.txt bu sayfaya erişime izin vermiyor.");
  }

  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml", "Accept-Language": "tr-TR,tr;q=0.9" },
      redirect: "follow", signal: AbortSignal.timeout(15000), cache: "no-store",
    });
  } catch (e) {
    throw new TgoError(502, `TGO sayfasına ulaşılamadı (${e instanceof Error ? e.message : "ağ hatası"}).`);
  }
  if (res.status === 404) {
    throw new TgoError(404, "Restoran bulunamadı (TGO sayfası 404 döndü). URL'deki numarayı kontrol edin.");
  }
  if (res.status === 401 || res.status === 403 || res.status === 429) {
    throw new TgoError(502, `TGO sayfası erişimi reddetti (HTTP ${res.status}). Engel aşılmaya çalışılmaz; farklı bir kaynak deneyin (OpenStreetMap veya elle giriş).`);
  }
  if (!res.ok) throw new TgoError(502, `TGO sayfası alınamadı (HTTP ${res.status}).`);
  let finalHost = "";
  try { finalHost = new URL(res.url || url).hostname.toLowerCase().replace(/^www\./, ""); } catch { finalHost = ""; }
  if (finalHost !== "tgoyemek.com") throw new TgoError(502, "Beklenmeyen yönlendirme: sayfa TGO Yemek üzerinde değil.");

  const html = await readCapped(res, MAX_BYTES);
  const candidate = parseTgoHtml(html, url);
  return { candidate, bytes: html.length, durationMs: Date.now() - started };
}
