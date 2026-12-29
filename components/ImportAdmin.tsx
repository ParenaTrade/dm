"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import IL_ILCE from "@/lib/data/il-ilce.json";

const IL: Record<string, string[]> = IL_ILCE;
const SEL = "w-full rounded-[4px] border border-line bg-surface px-3 py-2 text-sm";
import { Badge, Button, Card, Checkbox, EmptyState, Field, Icon, Input, Notice, Select, Table, Td, Th, useToast } from "@/components/ds";
import { DashSectionHead } from "@/components/Dash";

type Cand = {
  id: string; source?: string; source_id?: string | null; name: string; category: string; address: string | null; district: string | null; city: string | null;
  neighborhood?: string | null; phone: string | null; website: string | null; image_urls: string[]; image_source: string | null;
  source_url: string | null; duplicate_of: string | null; status: "NEW" | "SELECTED" | "IMPORTED" | "REJECTED";
  raw?: { productCount?: number; menuCategories?: number } | null;
};
type Cat = { key: string; label: string };

const STATUS_TONE = { NEW: "neutral", SELECTED: "info", IMPORTED: "positive", REJECTED: "danger" } as const;
const STATUS_LABEL = { NEW: "Yeni", SELECTED: "Seçildi", IMPORTED: "Kaydedildi", REJECTED: "Reddedildi" } as const;

async function call(body: Record<string, unknown>) {
  const res = await fetch("/api/admin/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || j.ok === false) throw new Error(String(j.error ?? "İşlem başarısız."));
  return j;
}

/** Admin → "İşletme İçe Aktarma": ücretsiz kaynaktan tara → seç → kaydet. */
export default function ImportAdmin() {
  const toast = useToast();
  const [cats, setCats] = useState<Cat[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [city, setCity] = useState("İstanbul");
  const [district, setDistrict] = useState("");
  const [rows, setRows] = useState<Cand[]>([]);
  const [status, setStatus] = useState("NEW");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [tgoUrl, setTgoUrl] = useState("");
  const [gQuery, setGQuery] = useState("");
  const [consent, setConsent] = useState(false);

  const load = useCallback(async () => {
    const p = new URLSearchParams({ status });
    if (q.trim()) p.set("q", q.trim());
    const res = await fetch(`/api/admin/import?${p}`, { cache: "no-store" });
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; rows?: Cand[]; categories?: Cat[]; error?: string };
    if (!res.ok || !j.ok) { toast.push({ title: j.error ?? "Liste alınamadı.", tone: "danger" }); return; }
    setRows(j.rows ?? []);
    if (j.categories) { setCats(j.categories); setPicked((p) => (p.length ? p : j.categories!.map((c) => c.key))); }
    setSel(new Set());
  }, [status, q, toast]);

  useEffect(() => { void load(); }, [load]);

  const run = async (name: string, fn: () => Promise<void>) => {
    setBusy(name);
    try { await fn(); } catch (e) { toast.push({ title: e instanceof Error ? e.message : "Hata", tone: "danger" }); }
    finally { setBusy(null); }
  };

  const ids = useMemo(() => Array.from(sel), [sel]);
  const toggle = (id: string, on: boolean) => setSel((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  const selectable = rows.filter((r) => (r.status !== "IMPORTED" || r.source === "tgo"));

  return (
    <div>
      <DashSectionHead
        eyebrow="Operasyon"
        title="İşletme içe aktarma"
        desc="İşletmeleri ücretsiz kaynaklardan (OpenStreetMap veya TGO Yemek restoran sayfası) listeler; yalnızca seçtiklerinizi kaydeder. Kaynak her adayda görünür; sayfada olmayan alanlar boş bırakılır."
      />
      <Notice tone="info" title="Kaynak ve izin notu" className="mb-4">
        OpenStreetMap verisi © OpenStreetMap katkıcıları (ODbL) kaynağındandır. TGO Yemek menü/fiyat/görsel bilgileri
        ilgili restoran sayfasından alınır (kaynak bağlantısı adayda saklanır). <b>Google Haritalar sayfaları kazınmaz</b>:
        Google kullanım koşulları otomatik veri toplamayı yasaklar, bu yüzden Google Haritalar için aşağıda açık uyarı ve
        alternatif kaynaklar sunulur. Kaydedilen işletmeler <b>doğrulanmamış ve sipariş almayan</b> olarak açılır.
        Görseller yalnızca bağlantıdır; yayına almadan önce işletmeden izin alın, sahibi talep ederse silin.
      </Notice>

      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <Field label="TGO Yemek işletme ID" hint="sayfadan restoran bilgisi ve menü (kategori, ürün, fiyat, açıklama, görsel) alınır.">
            <div className="flex items-center gap-1">
              <span className="text-sm text-muted">https://tgoyemek.com/restoranlar/</span>
              <Input value={tgoUrl} onChange={(e) => setTgoUrl((e.target.value.match(/restoranlar\/(\d+)/)?.[1] ?? e.target.value.replace(/\D/g, "")).slice(0, 12))} placeholder="İşletme ID (ör. 235113)" inputMode="numeric" />
            </div>
          </Field>
          <div className="flex items-end">
            <Button
              icon={<Icon.search size={15} />}
              loading={busy === "tgo"}
              disabled={!tgoUrl.trim()}
              onClick={() => run("tgo", async () => {
                const r = await call({ action: "tgo_fetch", url: `https://tgoyemek.com/restoranlar/${tgoUrl}` });
                const c = (r.candidate ?? {}) as { name?: string; duplicate_of?: string | null };
                const f = (r.fetched ?? {}) as { menuCategories?: number; products?: number; bytes?: number; durationMs?: number };
                const miss = (r.missing as string[] | undefined) ?? [];
                setInfo(
                  `TGO: ${c.name ?? "Restoran"} — ${String(f.menuCategories ?? 0)} menü kategorisi, ${String(f.products ?? 0)} ürün` +
                  ` (${Math.round((f.bytes ?? 0) / 1024)} KB, ${String(f.durationMs ?? 0)} ms)` +
                  `${miss.length ? ` · sayfada olmayan: ${miss.join(", ")} (boş bırakıldı)` : ""}` +
                  `${c.duplicate_of ? " · mevcut işletmeyle benzerlik olabilir" : ""}`,
                );
                setTgoUrl("");
                setStatus("NEW");
                await load();
              })}
            >TGO sayfasını getir</Button>
          </div>
        </div>
        <div className="mt-3 rounded-[6px] border border-line bg-surface2 p-3 text-[0.8rem] text-muted">
          <b className="text-ink">Google Haritalar:</b> Google Haritalar sayfalarından otomatik veri toplama desteklenmiyor
          (Google kullanım koşulları ve ücretli API kısıtı). Alternatifler: yukarıdaki TGO Yemek URL&apos;si, aşağıdaki
          OpenStreetMap taraması veya Google Haritalar&apos;da elle arama yapıp bilgileri elle girme.
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <Input value={gQuery} onChange={(e) => setGQuery(e.target.value)} placeholder="İşletme adı, ilçe, şehir" maxLength={120} className="max-w-xs" />
            <Button variant="secondary" size="sm" icon={<Icon.external size={14} />} href={gQuery.trim() ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(gQuery.trim())}` : ""}>
              Google Haritalar&apos;da ara
            </Button>
          </div>
        </div>
      </Card>

      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="İl" required>
            <select className={SEL} value={city} onChange={(e) => { setCity(e.target.value); setDistrict(""); }}>
              {Object.keys(IL).map((n) => <option key={n}>{n}</option>)}
            </select>
          </Field>
          <Field label="İlçe (isteğe bağlı)" hint="Boş bırakırsanız ilin tamamı taranır.">
            <select className={SEL} value={district} onChange={(e) => setDistrict(e.target.value)}>
              <option value="">Tüm ilçeler</option>
              {(IL[city] ?? []).map((n) => <option key={n}>{n}</option>)}
            </select>
          </Field>
          <div className="flex items-end">
            <Button
              icon={<Icon.search size={15} />}
              loading={busy === "search"}
              disabled={!city.trim() || !picked.length}
              onClick={() => run("search", async () => {
                const r = await call({ action: "search", city, district, categories: picked });
                setInfo(`${String(r.area)} — ${String(r.found)} işletme bulundu, ${String(r.newCount)} yeni.`);
                setStatus("NEW");
                await load();
              })}
            >Tara</Button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
          {cats.map((c) => (
            <Checkbox key={c.key} checked={picked.includes(c.key)} label={c.label}
              onChange={(v) => setPicked((p) => (v ? [...p, c.key] : p.filter((k) => k !== c.key)))} />
          ))}
        </div>
        {info ? <p className="mt-3 text-[0.82rem] text-muted">{info}</p> : null}
      </Card>

      <div className="mb-3 flex flex-wrap items-end gap-3">
        <Field label="Durum"><Select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="NEW">Yeni</option><option value="SELECTED">Seçildi</option>
          <option value="IMPORTED">Kaydedildi</option><option value="REJECTED">Reddedildi</option><option value="ALL">Tümü</option>
        </Select></Field>
        <Field label="Ad ara"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="İşletme adı" /></Field>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" disabled={!ids.length} loading={busy === "enrich"}
            icon={<Icon.image size={14} />}
            onClick={() => run("enrich", async () => {
              const r = await call({ action: "enrich", ids });
              toast.push({ title: `${String(r.withImages)} işletmede görsel bağlantısı bulundu`, desc: (r.notes as string[] | undefined)?.join(" · ") });
              await load();
            })}>Görsel bağlantısı bul</Button>
          <Button variant="ghost" size="sm" disabled={!ids.length}
            onClick={() => run("rej", async () => { await call({ action: "mark", ids, status: "REJECTED" }); await load(); })}>Reddet</Button>
          <label className="text-sm"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> İşletme sahibinden izin alındı</label>
          <Button size="sm" disabled={!ids.length || !consent} loading={busy === "import"} icon={<Icon.check size={14} />}
            onClick={() => run("import", async () => {
              const r = await call({ action: "import", ids, consent, defaultCity: city });
              const failed = (r.failed as string[]) ?? [];
              toast.push({
                title: `${String(r.imported)} işletme kaydedildi`,
                desc: [
                  Number(r.products) ? `${String(r.products)} menü ürünü kaydedildi` : "",
                  Number(r.skippedDuplicate) ? `${String(r.skippedDuplicate)} mükerrer atlandı` : "",
                  failed.length ? `${failed.length} hata: ${failed[0]}` : "",
                ].filter(Boolean).join(" · ") || undefined,
                tone: failed.length ? "warning" : "positive",
              });
              await load();
            })}>Seçilenleri kaydet ({ids.length})</Button>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState title="Aday yok" desc="Şehir ve kategori seçip Tara'ya basın." />
      ) : (
        <Table>
          <thead><tr>
            <Th><Checkbox checked={selectable.length > 0 && selectable.every((r) => sel.has(r.id))} label="" onChange={(v) => setSel(v ? new Set(selectable.map((r) => r.id)) : new Set())} /></Th>
            <Th>İşletme</Th><Th>Kategori</Th><Th>Adres</Th><Th>İletişim</Th><Th>Görsel</Th><Th>Durum</Th>
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <Td><Checkbox checked={sel.has(r.id)} disabled={r.status === "IMPORTED" && r.source !== "tgo"} label="" onChange={(v) => toggle(r.id, v)} /></Td>
                <Td strong>
                  {r.source_url ? <a href={r.source_url} target="_blank" rel="noopener noreferrer" className="underline">{r.name}</a> : r.name}
                  {r.source === "tgo" ? <span className="ml-2"><Badge tone="info">TGO Yemek</Badge></span> : r.source === "osm" ? <span className="ml-2"><Badge tone="neutral">OpenStreetMap</Badge></span> : null}
                  {r.duplicate_of ? <span className="ml-2"><Badge tone="warning">Mükerrer olabilir</Badge></span> : null}
                  {typeof r.raw?.productCount === "number" && r.raw.productCount > 0 ? (
                    <div className="text-[0.74rem] text-muted">{r.raw.productCount} ürün · {Number(r.raw.menuCategories ?? 0)} menü kategorisi</div>
                  ) : null}
                </Td>
                <Td>{r.category}</Td>
                <Td>
                  {[r.address, r.district, r.city].filter(Boolean).join(", ") || "—"}
                  {r.neighborhood ? <div className="text-[0.74rem] text-muted">Mahalle: {r.neighborhood}</div> : null}
                </Td>
                <Td>
                  {r.phone ?? "—"}
                  {r.website ? <div><a href={r.website} target="_blank" rel="noopener noreferrer nofollow" className="text-[0.74rem] underline">web sitesi</a></div> : null}
                </Td>
                <Td>
                  {r.image_urls.length ? (
                    <a href={r.image_urls[0]} target="_blank" rel="noopener noreferrer nofollow">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={r.image_urls[0]} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-10 w-14 rounded-[3px] border border-line object-cover" />
                    </a>
                  ) : "—"}
                </Td>
                <Td><Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
