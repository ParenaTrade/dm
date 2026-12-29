import { jsonError } from "@/lib/auth-actions";
import { getSessionUser } from "@/lib/authz";
import { ImportError, enrichImages, importSelected, importTgoCandidate, listCandidates, markCandidates, searchAndStore } from "@/lib/importers/service";
import { ALL_IMPORT_CATEGORIES, IMPORT_CATEGORIES } from "@/lib/importers/osm";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const ids = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(String).filter((s) => /^[0-9a-f-]{36}$/i.test(s)).slice(0, 500) : [];

/** İşletme içe aktarma (yalnızca ADMIN). Kaynaklar: OpenStreetMap (ücretsiz, ODbL) ve TGO Yemek restoran sayfaları (ücretsiz scrape). Google Haritalar kazınmaz (kullanım koşulları). */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") return jsonError(403, "Bu işlem yalnızca platform yöneticileri içindir.");
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action ?? "");
  try {
    if (action === "search") {
      const r = await searchAndStore({
        city: String(body.city ?? ""), district: String(body.district ?? ""),
        categories: Array.isArray(body.categories) ? body.categories.map(String) : [],
        limit: Number(body.limit) || 400,
      });
      return Response.json({ ok: true, ...r });
    }
    if (action === "tgo_fetch") {
      return Response.json({ ...(await importTgoCandidate(String(body.url ?? ""))) });
    }
    if (action === "enrich") return Response.json({ ok: true, ...(await enrichImages(ids(body.ids))) });
    if (action === "mark") {
      const status = String(body.status ?? "") as "NEW" | "SELECTED" | "REJECTED";
      return Response.json({ ...(await markCandidates(ids(body.ids), status)) });
    }
    if (action === "import") {
      if (body.consent !== true) return Response.json({ error: "İşletme sahibinden izin alındığını onaylayın." }, { status: 400 });
      const r = await importSelected({ email: user.email, role: user.role }, ids(body.ids), {
        allowDuplicates: body.allowDuplicates === true, defaultCity: String(body.defaultCity ?? ""),
      });
      return Response.json({ ok: true, ...r });
    }
    return jsonError(400, "Bilinmeyen işlem.");
  } catch (e) {
    if (e instanceof ImportError) return jsonError(e.status, e.message);
    return jsonError(500, e instanceof Error ? e.message : "Beklenmeyen hata.");
  }
}

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") return jsonError(403, "Yönetici erişimi gerekli.");
  const url = new URL(req.url);
  try {
    const rows = await listCandidates({
      status: url.searchParams.get("status") ?? "NEW", city: url.searchParams.get("city") ?? undefined,
      q: url.searchParams.get("q") ?? undefined,
    });
    const categories = ALL_IMPORT_CATEGORIES.map((k) => ({ key: k, label: IMPORT_CATEGORIES[k].label }));
    return Response.json({ ok: true, rows, categories });
  } catch (e) {
    if (e instanceof ImportError) return jsonError(e.status, e.message);
    return jsonError(500, "Liste alınamadı.");
  }
}
