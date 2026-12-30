/**
 * FAZ 13 — Ürün içe aktarma (XML / CSV / Excel satırları) + KDV oranı çözümleme (SAF modül).
 *
 * Kural (§4):
 *   business_id → işletmenin güncel kdv_rate'i → ürün için oran belirlenir → ürüne yazılır.
 *   - Ürünün KENDİ kdv oranı varsa (override) korunur, işletme varsayılanı onu EZMEZ.
 *   - Yoksa işletme oranı devralınır (kaynak: business_default).
 *   - Fiyat ve KDV dahil/hariç bilgisi korunur; fiyat tahmin edilmez, olmayan satır atlanır.
 *   - İşletme oranı yoksa (inceleme bekliyor) ürüne oran ATANMAZ → needs_review.
 */
import {
  foldKdvKey,
  isValidKdvRate,
  planImportedProductKdv,
  roundRate,
} from "../kdv";

export type ProductImportRow = {
  name?: string | null;
  description?: string | null;
  category?: string | null;
  price?: string | number | null;
  priceCents?: number | null;
  kdvRate?: string | number | null;
  kdvIncluded?: boolean | string | number | null;
  imageUrl?: string | null;
};

export type PlannedProduct = {
  name: string;
  description: string | null;
  category: string | null;
  priceCents: number;
  kdvRate: number | null;
  kdvIncluded: boolean;
  kdvSource: "product_override" | "business_default" | "needs_review";
  imageUrl: string | null;
};

export type ProductImportFormat = "xml" | "csv" | "rows";

const clean = (v: unknown, max = 200): string | null => {
  const s = String(v ?? "").replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
};

function decodeEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/gi, "&");
}

/**
 * Fiyatı kuruşa çevirir. "1.234,56" / "1234,56" / "1234.56" / "1234" desteklenir.
 * Geçersiz/boş → null (tahmini fiyat üretilmez).
 */
export function parsePriceToCents(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) return null;
    return Math.round(value * 100);
  }
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  let s = raw.replace(/[^\d.,]/g, "");
  if (!/\d/.test(s)) return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (lastComma >= 0) {
    const parts = s.split(",");
    s = parts.length === 2 && parts[1].length <= 2 ? `${parts[0]}.${parts[1]}` : s.replace(/,/g, "");
  } else if (lastDot >= 0) {
    const parts = s.split(".");
    if (parts.length > 2) s = parts.join("");
    else if (parts[1].length === 3 && parts[0].length <= 3) s = parts.join(""); // 1.234 → binlik ayırıcı
  }
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export function parseRateValue(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const s = String(value).replace("%", "").replace(",", ".").trim();
  if (!s) return null;
  const n = Number(s);
  return isValidKdvRate(n) ? roundRate(n) : null;
}

export function parseBoolValue(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  const s = foldKdvKey(value);
  return ["true", "1", "evet", "dahil", "kdv dahil", "yes", "y", "var"].includes(s);
}

/* ------------------------------------------------------------------ *
 * XML
 * ------------------------------------------------------------------ */

const XML_BLOCK = /<(?:[\w.-]+:)?(product|item|urun|ürün)\b[^>]*>[\s\S]*?<\/(?:[\w.-]+:)?\1>/gi;

/** Basit ürün XML'i: <product><name/><price/><category/><kdvRate/><kdvIncluded/><description/><imageUrl/></product>. */
export function parseProductXml(xml: string): ProductImportRow[] {
  const src = String(xml ?? "");
  const out: ProductImportRow[] = [];
  const blocks = src.match(XML_BLOCK) ?? [];
  for (const block of blocks) {
    const get = (tags: string[]): string => {
      for (const t of tags) {
        const m = block.match(new RegExp(`<(?:[\\w.-]+:)?${t}\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${t}>`, "i"));
        if (m) return decodeEntities(m[1]).replace(/\s+/g, " ").trim();
      }
      return "";
    };
    const name = get(["name", "ad", "title", "productName", "product_name", "product-name"]);
    if (!name) continue;
    const price = get(["price", "fiyat", "unitPrice", "unit_price", "unit-price", "amount"]);
    out.push({
      name,
      description: get(["description", "aciklama", "açıklama", "desc"]) || null,
      category: get(["category", "kategori", "group"]) || null,
      price: price || null,
      kdvRate: get(["kdvRate", "kdv_rate", "kdv-rate", "kdv", "vatRate", "vat_rate", "taxRate", "tax_rate"]) || null,
      kdvIncluded: get(["kdvIncluded", "kdv_included", "kdv-included", "kdvDahil", "kdv_dahil", "vatIncluded", "vat_included"]) || null,
      imageUrl: get(["imageUrl", "image_url", "image-url", "image", "gorsel", "görsel"]) || null,
    });
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * CSV
 * ------------------------------------------------------------------ */

const CSV_HEADERS: Record<keyof ProductImportRow, string[]> = {
  name: ["name", "ad", "urun", "urun adi", "product", "product name", "title", "menu"],
  description: ["description", "aciklama", "detay", "desc"],
  category: ["category", "kategori", "kategori adi", "category name", "grup", "group"],
  price: ["price", "fiyat", "satis fiyati", "tutar", "amount", "unit price", "birim fiyat"],
  priceCents: [],
  kdvRate: ["kdv", "kdv orani", "kdv_rate", "kdvrate", "vat", "vat rate", "tax rate", "oran"],
  kdvIncluded: ["kdv dahil", "kdv_dahil", "kdv dahil mi", "kdv_included", "kdvincluded", "dahil", "vat included"],
  imageUrl: ["image", "image url", "image_url", "gorsel", "resim", "fotograf"],
};

function headerField(cell: string): keyof ProductImportRow | null {
  const k = foldKdvKey(cell);
  for (const [field, aliases] of Object.entries(CSV_HEADERS) as Array<[keyof ProductImportRow, string[]]>) {
    if (aliases.includes(k)) return field;
  }
  return null;
}

function parseCsvCells(text: string, delim: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; }
        else inQ = false;
      } else cell += ch;
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

/** Ürün CSV'si: başlık satırı ad/fiyat/kategori/kdv... (Türkçe veya İngilizce); ayırıcı ; , TAB. */
export function parseProductCsv(text: string): ProductImportRow[] {
  const src = String(text ?? "").replace(/^\uFEFF/, "");
  const firstLine = src.split(/\r?\n/).find((l) => l.trim() !== "") ?? "";
  const counts: Array<[string, number]> = [
    [";", (firstLine.match(/;/g) ?? []).length],
    [",", (firstLine.match(/,/g) ?? []).length],
    ["\t", (firstLine.match(/\t/g) ?? []).length],
  ];
  counts.sort((a, b) => b[1] - a[1]);
  const delim = counts[0][1] > 0 ? counts[0][0] : ",";
  const cells = parseCsvCells(src, delim);
  if (!cells.length) return [];

  const headerMap = cells[0].map((c) => headerField(c));
  const hasHeader = headerMap.some((h) => h === "name");
  const out: ProductImportRow[] = [];
  const start = hasHeader ? 1 : 0;
  for (let r = start; r < cells.length; r++) {
    const row = cells[r];
    if (!hasHeader) {
      if (!row[0]?.trim()) continue;
      out.push({
        name: row[0],
        price: row[1] ?? null,
        category: row[2] ?? null,
        kdvRate: row[3] ?? null,
        kdvIncluded: row[4] ?? null,
      });
      continue;
    }
    const item: ProductImportRow = {};
    row.forEach((cell, i) => {
      const field = headerMap[i];
      if (field) (item as Record<string, unknown>)[field] = cell;
    });
    if (Object.keys(item).length) out.push(item);
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Excel / tablo satırları (başlıklı nesne dizisi)
 * ------------------------------------------------------------------ */

export function normalizeProductRows(rows: Array<Record<string, unknown>>): ProductImportRow[] {
  const out: ProductImportRow[] = [];
  for (const raw of rows ?? []) {
    if (!raw || typeof raw !== "object") continue;
    const item: ProductImportRow = {};
    for (const [key, value] of Object.entries(raw)) {
      const field = headerField(key);
      if (field) (item as Record<string, unknown>)[field] = value;
    }
    if (clean(item.name)) out.push(item);
  }
  return out;
}

export function parseImportedProductRows(
  format: ProductImportFormat,
  payload: string | Array<Record<string, unknown>>,
): ProductImportRow[] {
  if (format === "xml") return parseProductXml(String(payload ?? ""));
  if (format === "csv") return parseProductCsv(String(payload ?? ""));
  if (format === "rows") return normalizeProductRows(Array.isArray(payload) ? payload : []);
  return [];
}

/* ------------------------------------------------------------------ *
 * KDV planlama
 * ------------------------------------------------------------------ */

export function planImportedProducts(input: { businessKdvRate: number | null | undefined; rows: ProductImportRow[] }): PlannedProduct[] {
  const businessRate =
    input.businessKdvRate != null && isValidKdvRate(input.businessKdvRate) ? Number(input.businessKdvRate) : null;
  const out: PlannedProduct[] = [];
  const seen = new Set<string>();
  for (const r of input.rows) {
    const name = clean(r.name, 200);
    if (!name) continue;
    const priceCents =
      r.priceCents != null && Number.isFinite(Number(r.priceCents))
        ? Math.max(0, Math.round(Number(r.priceCents)))
        : parsePriceToCents(r.price);
    if (priceCents == null) continue;
    const dedupe = `${name.toLocaleLowerCase("tr-TR")}|${priceCents}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    const parsedRate = parseRateValue(r.kdvRate);
    const included = parseBoolValue(r.kdvIncluded);
    const base = {
      name,
      description: clean(r.description, 1000),
      category: clean(r.category, 120),
      priceCents,
      kdvIncluded: included,
      imageUrl: clean(r.imageUrl, 500),
    };
    if (businessRate == null) {
      out.push({
        ...base,
        kdvRate: parsedRate,
        kdvSource: parsedRate != null ? "product_override" : "needs_review",
      });
      continue;
    }
    const plan = planImportedProductKdv({ businessKdvRate: businessRate, productRate: parsedRate, productIncluded: included });
    out.push({ ...base, kdvRate: plan.kdvRate, kdvSource: plan.source });
  }
  return out;
}

/** Biçim + veri + işletme oranı → içe aktarılacak ürünler (KDV'leri çözülmüş). */
export function resolveImportedProductsKdv(input: {
  format: ProductImportFormat;
  payload: string | Array<Record<string, unknown>>;
  businessKdvRate: number | null | undefined;
}): PlannedProduct[] {
  return planImportedProducts({
    businessKdvRate: input.businessKdvRate,
    rows: parseImportedProductRows(input.format, input.payload),
  });
}
