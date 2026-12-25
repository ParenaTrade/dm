import "server-only";
/**
 * İçe aktarma servisi (yalnızca yönetici oturumuyla; RLS `is_admin()` zaten şart koşar).
 *   search  → OSM'den çek, adayları `import_candidates`a yaz (tekrar çekilenleri günceller)
 *   enrich  → web sitesi olan adaylar için görsel bağlantısı bul
 *   mark    → seç / reddet / geri al
 *   import  → SEÇİLENLERİ `businesses`a yaz (doğrulanmamış, sipariş almıyor)
 */
import { createClient } from "@/lib/supabase/server";
import { haversineKm } from "@/lib/geodist";
import { slugify } from "@/lib/money";
import { logAudit } from "@/lib/queries";
import { buildOverpassQuery, fetchOverpass, parseOverpass, resolveArea, type ImportCategory, ALL_IMPORT_CATEGORIES } from "@/lib/importers/osm";
import { imagesFromWebsite } from "@/lib/importers/images";

type Row = Record<string, unknown>;
export class ImportError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const norm = (s: string) =>
  s.toLocaleLowerCase("tr-TR").replace(/[^a-z0-9çğıöşü]+/g, " ").trim();

export type ImportActor = { email: string; role: string };

let lastSearchAt = 0;

export async function searchAndStore(input: { city: string; district?: string; categories: string[]; limit?: number }) {
  const city = String(input.city ?? "").trim().slice(0, 60);
  const district = String(input.district ?? "").trim().slice(0, 60);
  if (!city) throw new ImportError(400, "Şehir gerekli.");
  const cats = (input.categories ?? []).filter((c): c is ImportCategory => (ALL_IMPORT_CATEGORIES as string[]).includes(c));
  if (!cats.length) throw new ImportError(400, "En az bir kategori seçin.");
  if (Date.now() - lastSearchAt < 8000) throw new ImportError(429, "Çok sık arama. Birkaç saniye bekleyin (kaynak servis yükünü korur).");
  lastSearchAt = Date.now();

  let area;
  try { area = await resolveArea(city, district || undefined); }
  catch (e) { throw new ImportError(404, e instanceof Error ? e.message : "Bölge bulunamadı."); }
  let json: unknown;
  try { json = await fetchOverpass(buildOverpassQuery(area, cats, input.limit ?? 400)); }
  catch (e) { throw new ImportError(502, e instanceof Error ? e.message : "Kaynak servis hatası."); }
  const found = parseOverpass(json, { city, district: district || null });

  const sb = await createClient();
  // Mevcut işletmelerle çakışma: aynı telefon ya da (benzer ad + 120 m)
  const { data: existing } = await sb.from("businesses").select("id, name, phone, lat, lng").limit(5000);
  const biz = (existing ?? []) as Row[];
  const dupOf = (c: (typeof found)[number]): string | null => {
    const cn = norm(c.name);
    const cp = c.phone?.replace(/\D/g, "").slice(-10);
    for (const b of biz) {
      const bp = String(b.phone ?? "").replace(/\D/g, "").slice(-10);
      if (cp && bp && cp === bp) return String(b.id);
      const bn = norm(String(b.name ?? ""));
      if (bn && (bn === cn) && c.lat != null && c.lng != null && typeof b.lat === "number" && typeof b.lng === "number") {
        if (haversineKm({ lat: c.lat, lng: c.lng }, { lat: b.lat, lng: b.lng }) < 0.12) return String(b.id);
      }
    }
    return null;
  };

  const ids = found.map((c) => c.sourceId);
  const { data: prior } = ids.length
    ? await sb.from("import_candidates").select("source_id, status, image_urls").eq("source", "osm").in("source_id", ids.slice(0, 1000))
    : { data: [] as Row[] };
  const priorMap = new Map<string, Row>(((prior ?? []) as Row[]).map((r) => [String(r.source_id), r]));

  const rows = found.slice(0, 1000).map((c) => {
    const p = priorMap.get(c.sourceId);
    const keepImgs = Array.isArray(p?.image_urls) && (p!.image_urls as string[]).length > 0;
    return {
      source: "osm", source_id: c.sourceId, source_url: c.sourceUrl, name: c.name, category: c.category,
      sector_key: c.sectorKey, address: c.address, district: c.district, city: c.city, lat: c.lat, lng: c.lng,
      phone: c.phone, website: c.website, opening_hours: c.openingHours,
      ...(keepImgs ? {} : { image_urls: c.imageUrls }),
      raw: c.raw, duplicate_of: dupOf(c), updated_at: new Date().toISOString(),
      // Mevcut durum korunur (IMPORTED/SELECTED/REJECTED yeniden NEW'a dönmez)
      ...(p ? {} : { status: "NEW" }),
    };
  });
  let written = 0;
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await sb.from("import_candidates").upsert(rows.slice(i, i + 200), { onConflict: "source,source_id" });
    if (error) throw new ImportError(500, `Kayıt hatası: ${error.message}`);
    written += Math.min(200, rows.length - i);
  }
  return { area: area.label, found: found.length, saved: written, newCount: found.filter((c) => !priorMap.has(c.sourceId)).length };
}

export async function listCandidates(filter: { status?: string; city?: string; q?: string; limit?: number }) {
  const sb = await createClient();
  let q = sb.from("import_candidates").select("*").order("created_at", { ascending: false }).limit(Math.min(filter.limit ?? 500, 1000));
  if (filter.status && filter.status !== "ALL") q = q.eq("status", filter.status);
  if (filter.city) q = q.ilike("city", `%${filter.city.replace(/[%_]/g, "")}%`);
  if (filter.q) q = q.ilike("name", `%${filter.q.replace(/[%_]/g, "")}%`);
  const { data, error } = await q;
  if (error) throw new ImportError(500, error.message);
  return data ?? [];
}

export async function enrichImages(ids: string[]) {
  const pick = ids.slice(0, 15);
  const sb = await createClient();
  const { data } = await sb.from("import_candidates").select("id, website, image_urls").in("id", pick);
  let withImages = 0;
  const notes: string[] = [];
  for (const r of (data ?? []) as Row[]) {
    const site = String(r.website ?? "");
    const has = Array.isArray(r.image_urls) && (r.image_urls as string[]).length > 0;
    if (!site || has) continue;
    const res = await imagesFromWebsite(site);
    if (res.urls.length) {
      await sb.from("import_candidates").update({ image_urls: res.urls, image_source: res.source, updated_at: new Date().toISOString() }).eq("id", String(r.id));
      withImages++;
    } else if (res.note) notes.push(`${site}: ${res.note}`);
    await new Promise((ok) => setTimeout(ok, 600)); // site başına nazik bekleme
  }
  return { checked: pick.length, withImages, notes: notes.slice(0, 5) };
}

export async function markCandidates(ids: string[], status: "NEW" | "SELECTED" | "REJECTED") {
  if (!["NEW", "SELECTED", "REJECTED"].includes(status)) throw new ImportError(400, "Geçersiz durum.");
  const sb = await createClient();
  const { error } = await sb.from("import_candidates").update({ status, updated_at: new Date().toISOString() }).in("id", ids.slice(0, 500)).neq("status", "IMPORTED");
  if (error) throw new ImportError(500, error.message);
  return { ok: true };
}

async function uniqueSlug(sb: Awaited<ReturnType<typeof createClient>>, base: string): Promise<string> {
  const root = slugify(base).slice(0, 60) || "isletme";
  for (let i = 0; i < 5; i++) {
    const s = i === 0 ? root : `${root}-${Math.random().toString(36).slice(2, 6)}`;
    const { data } = await sb.from("businesses").select("id").eq("slug", s).maybeSingle();
    if (!data) return s;
  }
  return `${root}-${Date.now().toString(36)}`;
}

export async function importSelected(actor: ImportActor, ids: string[], opts: { allowDuplicates?: boolean; defaultCity?: string } = {}) {
  const sb = await createClient();
  const { data } = await sb.from("import_candidates").select("*").in("id", ids.slice(0, 200)).neq("status", "IMPORTED");
  const out = { imported: 0, skippedDuplicate: 0, failed: [] as string[] };
  for (const c of (data ?? []) as Row[]) {
    if (c.duplicate_of && !opts.allowDuplicates) { out.skippedDuplicate++; continue; }
    const imgs = Array.isArray(c.image_urls) ? (c.image_urls as string[]) : [];
    const city = String(c.city ?? opts.defaultCity ?? "").trim() || "İstanbul";
    const district = String(c.district ?? "").trim() || city;
    const slug = await uniqueSlug(sb, `${String(c.name)}-${district}`);
    const { data: b, error } = await sb.from("businesses").insert({
      slug, name: String(c.name), category: String(c.category), sector_key: String(c.sector_key ?? "market"),
      district, city, address: String(c.address ?? "").trim() || `${district}, ${city}`,
      lat: c.lat, lng: c.lng, phone: c.phone ?? null, website: c.website ?? null,
      cover_image: imgs[0] ?? null,
      description: null, verified: false, featured: false, accepting_orders: false,
      mode_gel_al: false, mode_paket_servis: false, mode_rezerve: false, plan_code: "FREE", country: "TR",
    }).select("id").single();
    if (error || !b) { out.failed.push(`${String(c.name)}: ${error?.message ?? "kayıt edilemedi"}`); continue; }
    if (imgs.length > 1) {
      await sb.from("business_media").insert(
        imgs.slice(1, 5).map((url, i) => ({ business_id: b.id, kind: "IMAGE", url, caption: c.image_source ? `Kaynak: ${String(c.image_source)}` : null, sort_order: i })),
      );
    }
    await sb.from("import_candidates").update({ status: "IMPORTED", business_id: b.id, updated_at: new Date().toISOString() }).eq("id", String(c.id));
    await logAudit(actor.email, actor.role, "BUSINESS_IMPORTED", "businesses", String(b.id), { source: c.source, sourceId: c.source_id });
    out.imported++;
  }
  return out;
}
