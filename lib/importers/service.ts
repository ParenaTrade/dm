import "server-only";
/**
 * İçe aktarma servisi (yalnızca yönetici oturumuyla; RLS `is_admin()` zaten şart koşar).
 *   search  → OSM'den çek, adayları `import_candidates`a yaz (tekrar çekilenleri günceller)
 *   tgo     → TGO Yemek restoran URL'sini çek (restoran + menü), aday olarak yaz
 *   enrich  → web sitesi olan adaylar için görsel bağlantısı bul
 *   mark    → seç / reddet / geri al
 *   import  → SEÇİLENLERİ `businesses`a yaz (doğrulanmamış, sipariş almıyor; TGO menüsü `products`a)
 */
import { createClient } from "@/lib/supabase/server";
import { haversineKm } from "@/lib/geodist";
import { slugify } from "@/lib/money";
import { logAudit } from "@/lib/queries";
import { buildOverpassQuery, fetchOverpass, parseOverpass, resolveArea, type ImportCategory, ALL_IMPORT_CATEGORIES } from "@/lib/importers/osm";
import { imagesFromWebsite } from "@/lib/importers/images";
import { fetchTgoRestaurant, TgoError, type TgoMenuItem } from "@/lib/importers/tgo";

type Row = Record<string, unknown>;
export class ImportError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const norm = (s: string) =>
  s.toLocaleLowerCase("tr-TR").replace(/[^a-z0-9çğıöşü]+/g, " ").trim();

export type ImportActor = { email: string; role: string };

let lastSearchAt = 0;

/** Mevcut işletmelerle çakışma: aynı telefon ya da (benzer ad + 120 m). */
function duplicateOf(c: { name: string; phone: string | null; lat: number | null; lng: number | null }, biz: Row[]): string | null {
  const cn = norm(c.name);
  const cp = c.phone?.replace(/\D/g, "").slice(-10);
  for (const b of biz) {
    const bp = String(b.phone ?? "").replace(/\D/g, "").slice(-10);
    if (cp && bp && cp === bp) return String(b.id);
    const bn = norm(String(b.name ?? ""));
    if (bn && bn === cn && c.lat != null && c.lng != null && typeof b.lat === "number" && typeof b.lng === "number") {
      if (haversineKm({ lat: c.lat, lng: c.lng }, { lat: b.lat, lng: b.lng }) < 0.12) return String(b.id);
    }
  }
  return null;
}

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
  const dupOf = (c: (typeof found)[number]): string | null => duplicateOf(c, biz);

  const ids = found.map((c) => c.sourceId);
  const { data: prior } = ids.length
    ? await sb.from("import_candidates").select("source_id, status, image_urls").eq("source", "osm").in("source_id", ids.slice(0, 1000))
    : { data: [] as Row[] };
  const priorMap = new Map<string, Row>(((prior ?? []) as Row[]).map((r) => [String(r.source_id), r]));

  const rows = found.slice(0, 1000).map((c) => {
    const p = priorMap.get(c.sourceId);
    const priorImgs = Array.isArray(p?.image_urls) ? (p!.image_urls as string[]) : [];
    // Toplu upsert'ta tüm satırlar aynı kolonları içermeli; eksik kolon NULL gider (NOT NULL hatası).
    // Mevcut durum korunur (IMPORTED/SELECTED/REJECTED yeniden NEW'a dönmez).
    return {
      source: "osm", source_id: c.sourceId, source_url: c.sourceUrl, name: c.name, category: c.category,
      sector_key: c.sectorKey, address: c.address, district: c.district, city: c.city, lat: c.lat, lng: c.lng,
      phone: c.phone, website: c.website, opening_hours: c.openingHours,
      image_urls: priorImgs.length ? priorImgs : c.imageUrls,
      raw: c.raw, duplicate_of: dupOf(c), updated_at: new Date().toISOString(),
      status: p ? String(p.status ?? "NEW") : "NEW",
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

/**
 * TGO Yemek restoran sayfasını çeker, adayı `import_candidates`a yazar (kaynak: tgo).
 * Sayfada olmayan alanlar (telefon, web sitesi...) boş bırakılır; eksikler yanıtta bildirilir.
 */
export async function importTgoCandidate(input: string) {
  let res: Awaited<ReturnType<typeof fetchTgoRestaurant>>;
  try { res = await fetchTgoRestaurant(input); }
  catch (e) {
    if (e instanceof TgoError) throw new ImportError(e.status, e.message);
    throw new ImportError(502, e instanceof Error ? e.message : "TGO sayfası alınamadı.");
  }
  const c = res.candidate;
  const sb = await createClient();

  const { data: existing } = await sb.from("businesses").select("id, name, phone, lat, lng").limit(5000);
  const dup = duplicateOf(c, (existing ?? []) as Row[]);
  const { data: prior } = await sb.from("import_candidates")
    .select("id, status, image_urls").eq("source", "tgo").eq("source_id", c.sourceId).maybeSingle();
  const p = (prior ?? null) as Row | null;
  const keepImgs = Array.isArray(p?.image_urls) && (p!.image_urls as string[]).length > 0;

  const row = {
    source: "tgo", source_id: c.sourceId, source_url: c.sourceUrl, name: c.name, category: c.category,
    sector_key: c.sectorKey, address: c.address, district: c.district, city: c.city,
    quarter: c.quarter, neighborhood: c.neighborhood, lat: c.lat, lng: c.lng,
    phone: c.phone, website: c.website, opening_hours: c.openingHours,
    image_urls: keepImgs ? (p!.image_urls as string[]) : c.imageUrls, image_source: c.sourceUrl,
    menu: c.menu, raw: c.raw, duplicate_of: dup, updated_at: new Date().toISOString(),
    status: p ? String(p.status ?? "NEW") : "NEW",
  };
  const { data: saved, error } = await sb.from("import_candidates")
    .upsert(row, { onConflict: "source,source_id" })
    .select("id, source, source_id, source_url, name, category, address, district, city, neighborhood, phone, website, opening_hours, image_urls, duplicate_of, status")
    .single();
  if (error || !saved) throw new ImportError(500, `Kayıt hatası: ${error?.message ?? "aday yazılamadı"}`);

  const missing = [
    !c.phone ? "telefon" : null, !c.website ? "web sitesi" : null,
    !c.district ? "ilçe" : null, !c.city ? "il" : null, !c.openingHours ? "çalışma saatleri" : null,
  ].filter((x): x is string => Boolean(x));
  return {
    ok: true,
    candidate: saved,
    fetched: {
      url: c.sourceUrl, menuCategories: c.menu.categories.length, products: c.menu.productCount,
      bytes: res.bytes, durationMs: res.durationMs,
    },
    missing,
  };
}

export async function listCandidates(filter: { status?: string; city?: string; q?: string; limit?: number }) {
  const sb = await createClient();
  let q = sb.from("import_candidates")
    .select("id, source, source_id, source_url, name, category, address, district, city, neighborhood, phone, website, opening_hours, image_urls, image_source, duplicate_of, status, raw, created_at")
    .order("created_at", { ascending: false }).limit(Math.min(filter.limit ?? 500, 1000));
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
  const { data } = await sb.from("import_candidates").select("*").in("id", ids.slice(0, 200));
  const out = { imported: 0, skippedDuplicate: 0, products: 0, failed: [] as string[] };
  for (const c of (data ?? []) as Row[]) {
    // Zaten kayıtlı işletme: yeni kayıt açılmaz, yalnız boş alanlar ve boş menü tamamlanır.
    const existing = String(c.business_id ?? (opts.allowDuplicates ? "" : c.duplicate_of) ?? "") || null;
    const imgs = Array.isArray(c.image_urls) ? (c.image_urls as string[]) : [];
    const city = String(c.city ?? opts.defaultCity ?? "").trim() || "İstanbul";
    const district = String(c.district ?? "").trim() || city;
    const slug = await uniqueSlug(sb, `${String(c.name)}-${district}`);
    const { data: b, error } = existing ? { data: { id: existing }, error: null } : await sb.from("businesses").insert({
      slug, name: String(c.name), category: String(c.category), sector_key: String(c.sector_key ?? "market"),
      district, city, address: String(c.address ?? "").trim() || `${district}, ${city}`,
      ...(c.neighborhood ? { neighborhood: String(c.neighborhood) } : {}),
      ...(c.quarter ? { quarter: String(c.quarter) } : {}),
      lat: c.lat, lng: c.lng, phone: c.phone ?? null, website: c.website ?? null,
      cover_image: imgs[0] ?? null,
      description: null, verified: false, featured: false, accepting_orders: false,
      mode_gel_al: false, mode_paket_servis: false, mode_rezerve: false, plan_code: "FREE", country: "TR",
    }).select("id").single();
    if (error || !b) { out.failed.push(`${String(c.name)}: ${error?.message ?? "kayıt edilemedi"}`); continue; }
    let hasMenu = false;
    if (existing) {
      const { data: cur } = await sb.from("businesses").select("cover_image,phone,website,lat,lng").eq("id", existing).maybeSingle();
      const { count, error: cntErr } = await sb.from("products").select("id", { count: "exact", head: true }).eq("business_id", existing);
      if (!cur || cntErr) { out.failed.push(`${String(c.name)}: mevcut işletme okunamadı`); continue; }
      hasMenu = Boolean(count);
      const incoming: Row = { cover_image: imgs[0], phone: c.phone, website: c.website, lat: c.lat, lng: c.lng };
      const fill = Object.fromEntries(Object.entries(incoming).filter(([k, v]) => v != null && v !== "" && (cur as Row)[k] == null));
      if (Object.keys(fill).length) {
        const { error: uerr } = await sb.from("businesses").update(fill).eq("id", existing);
        if (uerr) out.failed.push(`${String(c.name)}: güncellenemedi (${uerr.message})`);
      }
    }
    if (!existing && imgs.length > 1) {
      await sb.from("business_media").insert(
        imgs.slice(1, 5).map((url, i) => ({ business_id: b.id, kind: "IMAGE", url, caption: c.image_source ? `Kaynak: ${String(c.image_source)}` : null, sort_order: i })),
      );
    }
    // TGO menüsü: yalnızca fiyatı olan, aktif ürünler `products`a yazılır (tahmini fiyat üretilmez).
    const menu = c.menu && typeof c.menu === "object" ? (c.menu as { categories?: unknown }) : null;
    if (menu && !hasMenu) {
      // Aynı ürün (ad + fiyat) bir kez kaydedilir, geçtiği tüm kategorilere bağlanır.
      // Platforma özel başlıklar sona alınır ve nötr adla kaydedilir.
      const platform = /uber|trendyol|tgo|yemeksepeti|getir/i, popular = /en sevilen|popüler/i;
      const cats = (Array.isArray(menu.categories) ? (menu.categories as { name?: unknown; products?: unknown }[]) : [])
        .map((c0) => {
          const n = String(c0?.name ?? "").trim().slice(0, 120) || "Menü";
          return { name: platform.test(n) ? "Fırsat Menüleri" : n, late: platform.test(n) || popular.test(n), products: Array.isArray(c0?.products) ? c0.products : [] };
        })
        .sort((x, y) => Number(x.late) - Number(y.late));
      const prods = new Map<string, Row>();
      const links = new Map<string, Set<string>>();
      for (const cat of cats) {
        for (const rawItem of cat.products) {
          const it = (rawItem ?? {}) as Partial<TgoMenuItem>;
          const pname = String(it.name ?? "").trim().slice(0, 200);
          if (!pname || it.active === false) continue;
          if (typeof it.price !== "number" || !Number.isFinite(it.price) || it.price < 0) continue;
          const key = `${pname.toLocaleLowerCase("tr")}|${Math.round(it.price * 100)}`;
          if (!prods.has(key)) {
            if (prods.size >= 500) continue;
            prods.set(key, {
              id: crypto.randomUUID(), business_id: b.id, name: pname,
              description: it.description ? String(it.description).slice(0, 1000) : null,
              price_cents: Math.round(it.price * 100), discount_price_cents: null,
              category: cat.name, image_url: it.imageUrl ? String(it.imageUrl).slice(0, 500) : null, active: true,
            });
          }
          links.set(cat.name, (links.get(cat.name) ?? new Set<string>()).add(String(prods.get(key)!.id)));
        }
      }
      const prodRows = [...prods.values()];
      let saved = true;
      for (let i = 0; i < prodRows.length; i += 200) {
        const { error: perr } = await sb.from("products").insert(prodRows.slice(i, i + 200));
        if (perr) { out.failed.push(`${String(c.name)}: menü kaydedilemedi (${perr.message})`); saved = false; break; }
        out.products += Math.min(200, prodRows.length - i);
      }
      let order = 0;
      for (const [name, ids2] of saved ? links : []) {
        const { data: mc, error: cerr } = await sb.from("menu_categories").insert({ business_id: b.id, name, sort_order: order++ }).select("id").single();
        const { error: lerr } = mc ? await sb.from("menu_category_items").insert([...ids2].map((product_id, n) => ({ category_id: mc.id, product_id, sort_order: n }))) : { error: cerr };
        if (lerr) { out.failed.push(`${String(c.name)}: kategori kaydedilemedi (${lerr.message})`); break; }
      }
    }
    await sb.from("import_candidates").update({ status: "IMPORTED", business_id: b.id, updated_at: new Date().toISOString() }).eq("id", String(c.id));
    await logAudit(actor.email, actor.role, "BUSINESS_IMPORTED", "businesses", String(b.id), { source: c.source, sourceId: c.source_id, sourceUrl: c.source_url, ownerConsentConfirmed: true });
    out.imported++;
  }
  return out;
}
