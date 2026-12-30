"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Badge, BarChart, Button, Card, Dialog, EmptyState, Field, Funnel, Icon, Input, Kpi, Notice, Pagination, QrPanel, Select,
  Table, Td, Th, Toggle, useToast,
} from "@/components/ds";
import { DashSectionHead, StatusBadge, type NavItem } from "@/components/Dash";
import { money, num, pct, shortDate, type Currency, type Lang } from "@/lib/money";
import type { getAdminData } from "@/lib/queries";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { BalancesView, InvoicesView, StatementView } from "@/components/AdminBilling";
import {
  ManualConversionDialog, NetworkDialog, OfferDialog, PostbackDialog, useAffiliateApi,
  type AffNetwork, type AffOffer,
} from "@/components/affiliateAdmin";
import { INTEGRATION_LABEL, type IntegrationType } from "@/lib/affiliate";
import SiteMediaAdmin, { type AdminVideo } from "@/components/SiteMediaAdmin";
import ImportAdmin from "@/components/ImportAdmin";
import type { SiteMediaMap } from "@/lib/siteMedia";

export type AdminData = Awaited<ReturnType<typeof getAdminData>>;

export const ADMIN_NAV: NavItem[] = [
  { key: "overview", label: "Platform Özeti", icon: <Icon.chart size={16} />, group: "Genel" },
  { key: "customers", label: "Müşteriler", icon: <Icon.users size={16} />, group: "Genel" },
  { key: "businesses", label: "İşletmeler ve Markalar", icon: <Icon.store size={16} />, group: "Genel" },
  { key: "moderation", label: "Kampanya Moderasyonu", icon: <Icon.shield size={16} />, group: "İçerik", badge: 0 },
  { key: "siteMedia", label: "Site Görsel ve Video", icon: <Icon.video size={16} />, group: "İçerik" },
  { key: "qr", label: "QR Etkinliği", icon: <Icon.qr size={16} />, group: "İçerik" },
  { key: "referrals", label: "Yönlendirme İzleme", icon: <Icon.share size={16} />, group: "İçerik" },
  { key: "bonusRules", label: "Damping Bonus Kuralları", icon: <Icon.bonus size={16} />, group: "İçerik" },
  { key: "affiliateOffers", label: "Affiliate Fırsatları", icon: <Icon.external size={16} />, group: "Affiliate" },
  { key: "affiliateNetworks", label: "Affiliate Ağ Durumu", icon: <Icon.globe size={16} />, group: "Affiliate" },
  { key: "affiliateCommissions", label: "Komisyon Raporları", icon: <Icon.receipt size={16} />, group: "Affiliate" },
  { key: "ads", label: "Reklam Paketleri", icon: <Icon.megaphone size={16} />, group: "Gelir" },
  { key: "ai", label: "AI Pazarlama Hizmetleri", icon: <Icon.spark size={16} />, group: "Gelir" },
  { key: "fees", label: "Hizmet Bedelleri", icon: <Icon.tag size={16} />, group: "Gelir" },
  { key: "invoices", label: "Faturalar", icon: <Icon.receipt size={16} />, group: "Gelir" },
  { key: "statement", label: "Hesap Ekstresi", icon: <Icon.layers size={16} />, group: "Gelir" },
  { key: "balances", label: "Hesap Bakiyeleri", icon: <Icon.chart size={16} />, group: "Gelir" },
  { key: "analytics", label: "Analitik", icon: <Icon.eye size={16} />, group: "Operasyon" },
  { key: "reports", label: "Raporlar", icon: <Icon.layers size={16} />, group: "Operasyon" },
  { key: "fraud", label: "Fraud ve Kötüye Kullanım", icon: <Icon.alert size={16} />, group: "Operasyon" },
  { key: "orders", label: "Siparişler", icon: <Icon.receipt size={16} />, group: "Operasyon" },
  { key: "kdvRates", label: "KDV Oranları", icon: <Icon.tag size={16} />, group: "Operasyon" },
  { key: "profil", label: "İşletme Bilgileri", icon: <Icon.layers size={16} />, group: "Operasyon" },
  { key: "site", label: "Web Siteleri", icon: <Icon.globe size={16} />, group: "Operasyon" },
  { key: "importBusinesses", label: "İşletme İçe Aktarma", icon: <Icon.upload size={16} />, group: "Operasyon" },
  { key: "settings", label: "Sistem Ayarları", icon: <Icon.settings size={16} />, group: "Operasyon" },
  { key: "audit", label: "Denetim Kayıtları", icon: <Icon.lock size={16} />, group: "Operasyon" },
];

export type AffiliateData = Awaited<ReturnType<typeof import("@/lib/queries").getAffiliateData>>;

/* ================================================================== *
 * FAZ 12D — admin medya yönetimi
 * (kapak/banner · "İşletmeden kareler" galerisi · video kütüphanesi ·
 *  storyboard sahne görselleri — işletme panelindeki akışların admin karşılığı)
 * ================================================================== */

type AdminMediaItem = { id: string; url: string | null; caption: string | null };
type AdminMediaVideo = {
  id: string;
  title: string;
  storagePath: string | null;
  scenes: { at: string; visual: string; caption: string; image?: string | null }[];
};

/** Özel (private) bucket'taki videoyu imzalı URL ile oynatır (admin oturumu). */
function AdminSignedVideo({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    setFailed(false);
    getBrowserSupabase()
      .storage.from("business-video")
      .createSignedUrl(path, 3600)
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setFailed(true);
        else setUrl(data.signedUrl);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [path]);
  if (failed) return <p className="mt-2 text-[0.76rem] text-muted">Video bağlantısı alınamadı (yetki veya ağ hatası).</p>;
  if (!url) return <p className="mt-2 text-[0.76rem] text-muted">Oynatıcı hazırlanıyor…</p>;
  return <video src={url} controls preload="metadata" className="mt-2 w-full rounded-[3px] bg-black" />;
}

function AdminMedia({ businessId }: { businessId: string }) {
  const toast = useToast();
  const [cover, setCover] = useState<string | null>(null);
  const [media, setMedia] = useState<AdminMediaItem[]>([]);
  const [vids, setVids] = useState<AdminMediaVideo[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [caption, setCaption] = useState("");

  const load = useCallback(() => {
    const sb = getBrowserSupabase();
    void Promise.all([
      sb.from("businesses").select("cover_image").eq("id", businessId).maybeSingle(),
      sb.from("business_media").select("id, url, caption, sort_order").eq("business_id", businessId).order("sort_order"),
      sb.from("video_assets").select("id, title, storage_path, scenes").eq("business_id", businessId).order("created_at", { ascending: false }),
    ])
      .then(([b, m, v]) => {
        const bRow = (b.data ?? null) as Record<string, unknown> | null;
        setCover((bRow?.cover_image as string | null) ?? null);
        setMedia(
          ((m.data ?? []) as Record<string, unknown>[]).map((r) => ({
            id: String(r.id),
            url: (r.url as string | null) ?? null,
            caption: (r.caption as string | null) ?? null,
          }))
        );
        setVids(
          ((v.data ?? []) as Record<string, unknown>[]).map((r) => ({
            id: String(r.id),
            title: String(r.title ?? ""),
            storagePath: (r.storage_path as string | null) ?? null,
            scenes: (r.scenes as AdminMediaVideo["scenes"]) ?? [],
          }))
        );
      })
      .catch(() => undefined);
  }, [businessId]);

  useEffect(() => {
    load();
  }, [load]);

  /** Sunucu action'ı — sayfa YENİLENMEZ (dialog açık kalır), liste tazelenir. */
  async function api(body: Record<string, unknown>, ok: string): Promise<boolean> {
    const res = await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({ ok: false }));
    if (json.ok) toast.push({ title: ok, tone: "positive" });
    else toast.push({ title: json.error ?? "İşlem başarısız", tone: "danger" });
    return Boolean(json.ok);
  }

  function checkImage(file: File): boolean {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.push({ title: "Geçersiz dosya türü", desc: "Yalnızca JPG, PNG veya WebP yüklenebilir.", tone: "danger" });
      return false;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.push({ title: "Dosya çok büyük", desc: "Görsel en fazla 5MB olabilir.", tone: "danger" });
      return false;
    }
    return true;
  }

  /** Görseli PUBLIC business-media bucket'ına, İŞLETMENİN klasörüne yükler. */
  async function uploadImage(file: File, name: string): Promise<{ path: string; url: string } | null> {
    const sb = getBrowserSupabase();
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${businessId}/${name}-${crypto.randomUUID()}.${ext}`;
    const { data, error } = await sb.storage.from("business-media").upload(path, file, { contentType: file.type, upsert: false });
    if (error) {
      toast.push({ title: "Yükleme başarısız", desc: error.message, tone: "danger" });
      return null;
    }
    const { data: pub } = sb.storage.from("business-media").getPublicUrl(data.path);
    return { path: data.path, url: pub.publicUrl };
  }

  async function uploadCover(file: File) {
    if (!checkImage(file)) return;
    setBusy("cover-up");
    try {
      const up = await uploadImage(file, "cover");
      if (up && (await api({ action: "business_cover", id: businessId, storagePath: up.path, url: up.url }, "Kapak güncellendi"))) load();
    } finally {
      setBusy(null);
    }
  }

  async function clearCover() {
    setBusy("cover-clear");
    try {
      if (await api({ action: "business_cover", id: businessId, storagePath: "", url: "" }, "Kapak kaldırıldı")) load();
    } finally {
      setBusy(null);
    }
  }

  async function addMedia(file: File) {
    if (!checkImage(file)) return;
    setBusy("media-add");
    try {
      const up = await uploadImage(file, "kare");
      if (up && (await api({ action: "business_media_add", business_id: businessId, storagePath: up.path, url: up.url, caption }, "Kare eklendi"))) {
        setCaption("");
        load();
      }
    } finally {
      setBusy(null);
    }
  }

  async function delMedia(id: string) {
    setBusy(`media-${id}`);
    try {
      if (await api({ action: "business_media_delete", id }, "Kare silindi")) load();
    } finally {
      setBusy(null);
    }
  }

  async function uploadVideo(file: File) {
    const okTypes = ["video/mp4", "video/webm", "video/quicktime"];
    if (!okTypes.includes(file.type)) {
      toast.push({ title: "Geçersiz dosya türü", desc: "Yalnızca MP4, WebM veya MOV yüklenebilir.", tone: "danger" });
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      toast.push({ title: "Dosya çok büyük", desc: "Video en fazla 100MB olabilir.", tone: "danger" });
      return;
    }
    setBusy("video-up");
    try {
      const sb = getBrowserSupabase();
      const ext = file.name.includes(".") ? (file.name.split(".").pop() || "mp4").toLowerCase() : "mp4";
      const path = `${businessId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await sb.storage.from("business-video").upload(path, file, { contentType: file.type, upsert: false });
      if (error) {
        toast.push({ title: "Yükleme başarısız", desc: error.message, tone: "danger" });
        return;
      }
      if (await api({ action: "video_upload_admin", business_id: businessId, storagePath: path, title: file.name.slice(0, 120) }, "Video kütüphaneye eklendi")) load();
    } catch {
      toast.push({ title: "Yükleme başarısız", desc: "Ağ hatası oluştu; tekrar dene.", tone: "danger" });
    } finally {
      setBusy(null);
    }
  }

  async function setScene(videoId: string, idx: number, image: string | null, file?: File) {
    setBusy(`${videoId}:${idx}`);
    try {
      let url = image;
      if (file) {
        if (!checkImage(file)) return;
        const up = await uploadImage(file, "sahne");
        if (!up) return;
        url = up.url;
      }
      const okMsg = file ? "Sahne görseli eklendi" : image ? "Sahne görseli güncellendi" : "Sahne görseli kaldırıldı";
      if (await api({ action: "scene_image", videoId, index: idx, image: url }, okMsg)) load();
    } finally {
      setBusy(null);
    }
  }

  const dashLabel = (busyKey: string) =>
    `inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[4px] border-2 border-dashed px-3 text-[0.8rem] font-medium ${
      busy === busyKey ? "cursor-wait border-line text-muted" : "cursor-pointer border-line text-ink-700 hover:border-accent hover:text-accent"
    }`;

  return (
    <div className="space-y-4">
      {/* kapak */}
      <div className="rounded-[4px] border border-line p-4">
        <p className="mb-1 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Kapak görseli (banner)</p>
        <p className="mb-3 text-[0.8rem] text-muted">İşletme sayfasının üst bandı. JPG/PNG/WebP — en fazla 5MB.</p>
        <div className="flex flex-wrap items-start gap-4">
          <div className="h-24 w-40 shrink-0 overflow-hidden rounded-[4px] border border-line bg-canvas">
            {cover ? <img src={cover} alt="Kapak" className="h-full w-full object-cover" /> : (
              <span className="flex h-full items-center justify-center text-[0.72rem] text-muted">Kapak yok</span>
            )}
          </div>
          <div className="flex flex-col items-start gap-2">
            <label className={dashLabel("cover-up")}>
              <Icon.upload size={14} />
              {busy === "cover-up" ? "Yükleniyor…" : "Kapak yükle"}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={!!busy}
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void uploadCover(f); }} />
            </label>
            {cover ? (
              <Button size="sm" variant="secondary" loading={busy === "cover-clear"} onClick={() => void clearCover()}>Kapağı kaldır</Button>
            ) : null}
          </div>
        </div>
      </div>

      {/* galeri */}
      <div className="rounded-[4px] border border-line p-4">
        <p className="mb-1 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">İşletmeden kareler (galeri)</p>
        <p className="mb-3 text-[0.8rem] text-muted">İşletmenin kamuya açık sayfasındaki &quot;Galeri&quot; bölümü. En fazla 24 kare.</p>
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <Field label="Altyazı (isteğe bağlı)">
            <Input value={caption} maxLength={120} placeholder="Örn. Hafta sonu menüsü" onChange={(e) => setCaption(e.target.value)} />
          </Field>
          <label className={dashLabel("media-add")}>
            <Icon.upload size={14} />
            {busy === "media-add" ? "Yükleniyor…" : "Kare yükle"}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={!!busy}
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addMedia(f); }} />
          </label>
        </div>
        {media.length ? (
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            {media.map((mm) => (
              <figure key={mm.id} className="relative overflow-hidden rounded-[4px] border border-line">
                <div className="aspect-[4/3] bg-canvas">
                  {mm.url ? <img src={mm.url} alt="" loading="lazy" className="h-full w-full object-cover" /> : null}
                </div>
                {mm.caption ? <figcaption className="truncate px-2 py-1 text-[0.7rem] text-muted">{mm.caption}</figcaption> : null}
                <button type="button" aria-label="Kareyi sil" disabled={busy !== null}
                  className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-[3px] border border-line bg-surface/90 text-[0.85rem] leading-none text-danger hover:border-danger disabled:opacity-50"
                  onClick={() => void delMedia(mm.id)}>✕</button>
              </figure>
            ))}
          </div>
        ) : (
          <p className="text-[0.8rem] text-muted">Henüz kare yok.</p>
        )}
      </div>

      {/* video kütüphanesi */}
      <div className="rounded-[4px] border border-line p-4">
        <p className="mb-1 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Video kütüphanesi</p>
        <p className="mb-3 text-[0.8rem] text-muted">
          Yüklenen videolar özel bucket&apos;a gider ve işletme panelinde oynatılır. MP4/WebM/MOV — en fazla 100MB.
        </p>
        <label className={dashLabel("video-up")}>
          <Icon.upload size={14} />
          {busy === "video-up" ? "Yükleniyor…" : "Video dosyası seç"}
          <input type="file" accept="video/mp4,video/webm,video/quicktime" className="sr-only" disabled={!!busy}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void uploadVideo(f); }} />
        </label>
        {vids.filter((v) => v.storagePath).length ? (
          <ul className="mt-3 space-y-3">
            {vids.filter((v) => v.storagePath).map((v) => (
              <li key={v.id} className="rounded-[4px] border border-line-soft p-3">
                <p className="truncate text-[0.86rem] font-semibold text-ink">{v.title}</p>
                <p className="text-[0.74rem] text-muted">Özel bucket · DRAFT</p>
                <AdminSignedVideo path={v.storagePath!} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-[0.8rem] text-muted">Bu işletmeye ait yüklenmiş video yok.</p>
        )}
      </div>

      {/* storyboard sahneleri */}
      {vids.filter((v) => v.scenes.length).length ? (
        <div className="rounded-[4px] border border-line p-4">
          <p className="mb-1 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Storyboard sahne görselleri</p>
          <p className="mb-3 text-[0.8rem] text-muted">Her sahneye görsel atanabilir; oynatıcıda &quot;Storyboard · sahne X/Y&quot; arkasında görünür.</p>
          <div className="space-y-4">
            {vids.filter((v) => v.scenes.length).map((v) => (
              <div key={v.id}>
                <p className="text-[0.86rem] font-semibold text-ink">{v.title}</p>
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {v.scenes.slice(0, 16).map((s, i) => {
                    const key = `${v.id}:${i}`;
                    return (
                      <div key={i} className="flex items-start gap-3 rounded-[4px] border border-line-soft p-2">
                        <div className="h-14 w-20 shrink-0 overflow-hidden rounded-[3px] border border-line bg-canvas">
                          {s.image ? <img src={s.image} alt="" loading="lazy" className="h-full w-full object-cover" /> : (
                            <span className="flex h-full items-center justify-center text-[0.7rem] text-muted">görsel yok</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[0.7rem] font-bold uppercase tracking-[0.1em] text-muted">Sahne {i + 1}/{v.scenes.length}</p>
                          <p className="truncate text-[0.76rem] text-ink-700" title={s.visual}>{s.visual}</p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            <label className={`inline-flex items-center gap-1 border border-line px-2 py-1 text-[0.7rem] font-medium ${busy ? "cursor-wait text-muted" : "cursor-pointer text-ink-700 hover:border-accent hover:text-accent"}`}>
                              {busy === key ? "Yükleniyor…" : s.image ? "Değiştir" : "Görsel yükle"}
                              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy !== null}
                                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void setScene(v.id, i, null, f); }} />
                            </label>
                            {s.image ? (
                              <button type="button" disabled={busy !== null}
                                className="border border-line px-2 py-1 text-[0.7rem] font-medium text-danger hover:border-danger disabled:opacity-50"
                                onClick={() => void setScene(v.id, i, null)}>Kaldır</button>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function AdminDashboard({ data, lang, currency, section, affiliate, media = {}, videos = [] }: { data: AdminData; lang: Lang; currency: Currency; section: string; affiliate: AffiliateData; media?: SiteMediaMap; videos?: AdminVideo[] }) {
  const toast = useToast();
  const [confirm, setConfirm] = useState<null | { title: string; desc: string; run: () => Promise<void> }>(null);
  const [page, setPage] = useState(1);
  // FAZ 12D — açık medya yöneticisi (İşletmeler bölümü).
  const [mediaBiz, setMediaBiz] = useState<null | { id: string; name: string }>(null);
  // Affiliate yönetimi: fırsat/ağ formları, postback paneli, manuel komisyon.
  const affCall = useAffiliateApi();
  const [offerDlg, setOfferDlg] = useState<null | { offer: AffOffer | null }>(null);
  const [netDlg, setNetDlg] = useState<null | { network: AffNetwork | null }>(null);
  const [pbNet, setPbNet] = useState<AffNetwork | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  // Onay diyaloğu section değişiminde kapanır (aksi halde yeni bölümde
  // Askıdan/Geri al'ın üzerine biniyordu).
  useEffect(() => { setConfirm(null); setMediaBiz(null); setOfferDlg(null); setNetDlg(null); setPbNet(null); setManualOpen(false); }, [section]);
  const c = data.counts;

  async function act(body: Record<string, unknown>, ok: string) {
    const res = await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({ ok: false }));
    if (json.ok) { toast.push({ title: ok, tone: "positive" }); setTimeout(() => window.location.reload(), 600); }
    else toast.push({ title: json.error ?? "İşlem başarısız", tone: "danger" });
  }
  const ask = (title: string, desc: string, run: () => Promise<void>) => setConfirm({ title, desc, run });

  if (section === "overview") return (
    <div>
      <DashSectionHead eyebrow="Platform" title="Genel durum" desc="Hizmet geliri ile müşteri indirimleri ayrı tutulur; burada yalnızca platform operasyonu görünür." action={<Badge tone="warning">Demo verisi</Badge>} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="İşletme / marka" value={c.businesses} icon={<Icon.store size={16} />} />
        <Kpi label="Müşteri" value={c.customers} icon={<Icon.users size={16} />} />
        <Kpi label="Yayındaki kampanya" value={c.campaignsLive} icon={<Icon.tag size={16} />} />
        <Kpi label="Moderasyon bekleyen" value={c.pendingModeration} icon={<Icon.shield size={16} />} />
        <Kpi label="QR okutma" value={c.qrScans} icon={<Icon.qr size={16} />} />
        <Kpi label="Doğrulanmış kullanım" value={c.verifiedUsage} icon={<Icon.verified size={16} />} />
        <Kpi label="Açık fatura" value={c.invoicesOpen} icon={<Icon.receipt size={16} />} />
        <Kpi label="Fraud incelemesi" value={c.fraudOpen} icon={<Icon.alert size={16} />} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card><p className="mb-4 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Hizmet geliri (faturalanan / tahsil edilen)</p>
          <BarChart data={[c.billed, c.revenue]} labels={["Faturalanan", "Tahsil edilen"]} formatValue={(v) => money(v, currency, lang)} />
          <Notice tone="info" className="mt-4" icon={<Icon.info size={16} />}>Bu tutarlar DampingVar&apos;ın işletmelere kestiği hizmet bedelleridir. Müşteri indirimi veya ciro değildir.</Notice>
        </Card>
        <Card>
          <p className="mb-3 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Gelir ayrımı (asla toplanmaz)</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="border-2 border-line bg-canvas p-3">
              <p className="text-[0.72rem] font-bold uppercase tracking-[0.1em] text-info">A) Affiliate komisyonu</p>
              <p className="tabular mt-2 text-[1.15rem] font-semibold">{money(affiliate.totals.confirmedCents, currency, lang)}</p>
              <p className="text-[0.74rem] text-muted">doğrulanmış (onaylı + ödenmiş)</p>
              <p className="tabular mt-2 text-[0.9rem] text-warning">{money(affiliate.totals.unconfirmedCents, currency, lang)}</p>
              <p className="text-[0.74rem] text-muted">bekleyen · gelir sayılmaz</p>
            </div>
            <div className="border-2 border-line bg-canvas p-3">
              <p className="text-[0.72rem] font-bold uppercase tracking-[0.1em] text-accent">B) İşletme hizmet bedeli</p>
              <p className="tabular mt-2 text-[1.15rem] font-semibold">{money(c.billed, currency, lang)}</p>
              <p className="text-[0.74rem] text-muted">faturalanan</p>
              <p className="tabular mt-2 text-[0.9rem] text-positive">{money(c.revenue, currency, lang)}</p>
              <p className="text-[0.74rem] text-muted">tahsil edilen</p>
            </div>
          </div>
          <p className="mt-3 text-[0.76rem] leading-relaxed text-muted">
            Müşteri indirimleri (C) ve işletme satışları (D) bu tabloya dahil değildir; DampingVar işletme cirosunu
            varsaymaz veya raporlamaz.
          </p>
        </Card>
        <Card><p className="mb-4 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Olay hacmi</p>
          <HBarsInline rows={Object.entries(c.events).map(([k, v]) => ({ label: k, value: v as number }))} /></Card>
      </div>
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
    </div>
  );

  if (section === "customers") {
    const perPage = 8;
    const pages = Math.max(1, Math.ceil(data.customers.length / perPage));
    const safePage = Math.min(page, pages);
    const rows = data.customers.slice((safePage - 1) * perPage, safePage * perPage);
    return (
      <Wrap title="Müşteriler" desc="Kayıtlı müşteri hesapları ve etkinlik sayıları. Müşteri finansal bakiyesi tutulmaz.">
        <Table>
          <thead><tr><Th>Ad</Th><Th>E-posta</Th><Th>Rol</Th><Th>İşletme talebi</Th><Th>Konum</Th><Th>Dil / Para</Th><Th>Davet kodu</Th><Th right>Etkinlik</Th></tr></thead>
          <tbody>{rows.map((u) => {
            const req = data.pendingApprovals[u.id];
            const own = data.owners[u.id];
            return (
              <tr key={u.id}><Td strong>{u.name}</Td><Td>{u.email}</Td><Td><Badge tone={u.role === "ADMIN" ? "accent" : u.role === "BUSINESS" ? "dark" : "neutral"}>{u.role}</Badge></Td>
                <Td>{req ? (
                  <span className="flex items-center gap-2">
                    <Badge tone="warning">Bekliyor</Badge>
                    <span className="text-[0.76rem] text-muted">{req.name} · {req.category} · {req.district}</span>
                    <Button size="sm" onClick={() => void ask("İşletme onayı", `${u.name} → ${req.name}. Kullanıcının rolü business olur; işletme ve sahip personel kaydı açılır, paneli açılır.`, () => act({ action: "approve_business", user_id: u.id }, "İşletme onaylandı — panel açıldı"))}>Onayla</Button>
                  </span>
                ) : own ? (
                  <span className="flex items-center gap-2">
                    <Badge tone={own.active ? "dark" : "danger"}>{own.active ? "Onaylı" : "Askıda"}</Badge>
                    <span className="text-[0.76rem] text-muted">{own.businessName} · {own.staffRole}</span>
                    {own.active ? (
                      <Button size="sm" variant="secondary" onClick={() => void ask("Onayı geri al", `${u.name} → ${own.businessName}. İşletme askıya alınır (siteden gizlenir), panel erişimi kapanır, rolü customer olur.`, () => act({ action: "revoke_business", user_id: u.id }, "Onay geri alındı — işletme askıya alındı"))}>Geri al</Button>
                    ) : (
                      <Button size="sm" onClick={() => void ask("Askıdan al", `${u.name} → ${own.businessName}. İşletme yeniden yayına alınır, personel bağlantısı aktif olur, rolü business olur.`, () => act({ action: "approve_business", user_id: u.id }, "İşletme askıdan alındı"))}>Askıdan al</Button>
                    )}
                  </span>
                ) : "-"}</Td>
                <Td>{u.district ?? "-"} / {u.country}</Td><Td className="tabular">{u.lang} · {u.currency}</Td><Td className="tabular">{u.referralCode}</Td><Td right>{u.usages}</Td></tr>
            );
          })}</tbody>
        </Table>
        <Pagination page={safePage} pages={pages} onPage={setPage} />
        {/* Onayla / Geri al / Askıdan al butonları ask() ile dialog ister —
            bu bölümde ConfirmDialog render edilmezse butonlar hiçbir şey yapmaz. */}
        <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
      </Wrap>
    );
  }

  if (section === "reports") return <Reports data={data} lang={lang} currency={currency} />;

  if (section === "businesses") return <Wrap title="İşletmeler ve markalar" desc="Doğrulama, öne çıkarma ve paket ataması yönetici onayıyla yapılır.">
    {data.planRequests?.length ? (
      <Card className="mb-5 border-warning/50">
        <p className="mb-3 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Bekleyen paket talepleri ({data.planRequests.length})</p>
        <ul className="divide-y divide-line-soft">
          {data.planRequests.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <span className="text-[0.88rem]"><strong>{r.businessName}</strong> <span className="text-muted">{r.currentPlan} → </span><Badge tone="accent">{r.requestedPlan}</Badge>{r.createdAt ? <span className="ml-2 text-[0.74rem] text-muted">{shortDate(r.createdAt, lang)}</span> : null}</span>
              <span className="inline-flex gap-1.5">
                <Button size="sm" onClick={() => ask("Paket talebini onayla", `${r.businessName}: ${r.currentPlan} → ${r.requestedPlan}. Paket hemen değişir.`, () => act({ action: "plan_request_decide", id: r.id, approve: true }, "Paket talebi onaylandı"))}>Onayla</Button>
                <Button size="sm" variant="secondary" onClick={() => ask("Paket talebini reddet", `${r.businessName} talebi reddedilecek.`, () => act({ action: "plan_request_decide", id: r.id, approve: false }, "Talep reddedildi"))}>Reddet</Button>
              </span>
            </li>
          ))}
        </ul>
      </Card>
    ) : null}
    <Table><thead><tr><Th>İşletme</Th><Th>Kategori</Th><Th>Konum</Th><Th>Paket</Th><Th>Kampanya</Th><Th>Durum</Th><Th right>İşlem</Th></tr></thead>
      <tbody>{data.businesses.map((b) => (<tr key={b.id}>
        <Td strong>{b.name}<span className="ml-2 text-[0.72rem] text-muted">{b.slug}</span></Td><Td>{b.category}</Td><Td>{b.district}, {b.city} · {b.country}</Td>
        <Td><Badge tone={b.planCode === "BOOST" ? "accent" : b.planCode === "PRO" ? "dark" : "neutral"}>{b.planCode}</Badge></Td><Td right>{b.campaigns}</Td>
        <Td>{b.suspended ? <Badge tone="danger">Askıda</Badge> : b.verified ? <Badge tone="positive">Doğrulandı</Badge> : <Badge tone="warning">Bekliyor</Badge>}</Td>
        <Td right><span className="inline-flex gap-1.5">
          <Button size="sm" variant="ghost" icon={<Icon.upload size={13} />} onClick={() => setMediaBiz({ id: b.id, name: b.name })}>Medya</Button>
          <Button size="sm" variant="ghost" onClick={() => ask("İşletmeyi kalıcı olarak sil", `${b.name}: ürünler, menü, kampanyalar, siparişler ve diğer bağlı kayıtlar silinir. Geri alınamaz.`, async () => {
            const r = await fetch("/api/admin/business", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: b.id }) });
            const j = (await r.json().catch(() => ({}))) as { error?: string };
            if (!r.ok) window.alert(j.error ?? "Silinemedi.");
            else window.location.reload();
          })}>Sil</Button>
          <Button size="sm" variant="secondary" onClick={() => ask(b.verified ? "Doğrulamayı kaldır" : "İşletmeyi doğrula", `${b.name} — doğrulama durumu değişecek.`, () => act({ action: "business_verify", id: b.id, verified: !b.verified }, "Kayıt güncellendi"))}>{b.verified ? "Kaldır" : "Doğrula"}</Button>
          <Select value={b.planCode} onChange={(e) => void ask("Paket değiştir", `${b.name} → ${e.target.value}. Faturalandırma yeni pakete göre yapılır.`, () => act({ action: "business_plan", id: b.id, planCode: e.target.value }, "Paket güncellendi"))} className="h-8 py-0 text-[0.78rem]">
            {["FREE", "PRO", "BOOST", "AI28"].map((p) => <option key={p} value={p}>{p}</option>)}
          </Select>
        </span></Td></tr>))}</tbody></Table>
    <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
    {/* FAZ 12D — işletme medyası: kapak / galeri / video / storyboard sahnesi */}
    <Dialog
      open={!!mediaBiz}
      onClose={() => setMediaBiz(null)}
      width="max-w-3xl"
      title={mediaBiz ? `${mediaBiz.name} — medya yönetimi` : "Medya yönetimi"}
      desc="Dosyalar doğrudan Storage'a yüklenir; kayıtlar ilgili işletmenin verisine yazılır (denetim kaydı oluşur)."
    >
      {mediaBiz ? <AdminMedia businessId={mediaBiz.id} /> : null}
    </Dialog>
  </Wrap>;

  if (section === "moderation") return <Wrap title="Kampanya moderasyonu" desc="Koşulları eksik veya yanıltıcı kampanyaları reddet; onaylananlar müşteriye görünür.">
    <Table><thead><tr><Th>Kampanya</Th><Th>İşletme</Th><Th>İndirim</Th><Th>Bitiş</Th><Th>Durum</Th><Th right>Karar</Th></tr></thead>
      <tbody>{data.campaigns.map((cm) => (<tr key={cm.id}><Td strong>{cm.title}<span className="ml-2 text-[0.72rem] text-muted">{cm.code}</span></Td><Td>{cm.businessName}</Td>
        <Td className="tabular">{cm.discountPercent ? `%${cm.discountPercent}` : "—"}</Td><Td>{cm.endsAt ? shortDate(cm.endsAt, lang) : "—"}</Td>
        <Td><StatusBadge status={cm.moderationStatus} lang={lang} />{(!cm.serviceModes || cm.serviceModes.length === 3) ? null : cm.serviceModes.map((m) => <span key={m} className="ml-2"><Badge tone="positive">{m === "GEL_AL" ? "Gel-al" : m === "REZERVE" ? "Rezerve" : "Paket servis"}</Badge></span>)}{cm.paymentScope?.length === 1 ? <span className="ml-2"><Badge tone="accent">{cm.paymentScope[0] === "CASH_DOOR" ? "Nakite özel" : "Karta özel"}</Badge></span> : null}{cm.isSponsored ? <span className="ml-2"><Badge tone="accent">Sponsorlu</Badge></span> : null}</Td>
        <Td right><span className="inline-flex gap-1.5">
          <Button size="sm" onClick={() => ask("Kampanyayı onayla", cm.title, () => act({ action: "campaign_moderate", id: cm.id, decision: "APPROVED" }, "Onaylandı"))}>Onayla</Button>
          <Button size="sm" variant="danger" onClick={() => ask("Kampanyayı reddet", `${cm.title} yayından kaldırılacak.`, () => act({ action: "campaign_moderate", id: cm.id, decision: "REJECTED" }, "Reddedildi"))}>Reddet</Button>
          <Button size="sm" variant="ghost" onClick={() => void act({ action: "campaign_feature", id: cm.id, isSponsored: !cm.isSponsored }, "Sponsorluk güncellendi")}>{cm.isSponsored ? "Sponsorluğu kaldır" : "Sponsorlu yap"}</Button>
        </span></Td></tr>))}</tbody></Table>
    <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
  </Wrap>;

  if (section === "siteMedia") return <SiteMediaAdmin media={media} videos={videos} />;
  if (section === "importBusinesses") return <ImportAdmin />;

  if (section === "qr") return <Wrap title="QR etkinliği" desc="Okutma, doğrulamaya gönderme ve doğrulanmış kullanım ayrı olaylardır.">
    <div className="mb-5 grid gap-4 sm:grid-cols-4">
      <Kpi label="QR okutma" value={c.qrScans} /><Kpi label="Onay bekliyor" value={c.pendingVerification} />
      <Kpi label="Doğrulanmış" value={c.verifiedUsage} /><Kpi label="Olay: qr_scanned" value={c.events.qr_scanned} />
    </div>
    <Table><thead><tr><Th>Kampanya</Th><Th>İşletme</Th><Th>Müşteri</Th><Th>Kanal</Th><Th>Okutulma</Th><Th>Durum</Th></tr></thead>
      <tbody>{data.usages.map((u) => (<tr key={u.id}><Td strong>{u.campaignTitle}</Td><Td>{u.businessName}</Td><Td>{u.customerName}</Td><Td>{u.channel}</Td>
        <Td>{u.scannedAt ? shortDate(u.scannedAt, lang) : "—"}</Td><Td><StatusBadge status={u.status} lang={lang} /></Td></tr>))}</tbody></Table>
  </Wrap>;

  if (section === "referrals") return <Wrap title="Yönlendirme izleme" desc="Tek seviye davet; şüpheli davranışlar işaretlenir.">
    <Table><thead><tr><Th>Kod</Th><Th>Davet eden</Th><Th>Davet edilen</Th><Th>Durum</Th><Th>Sinyaller</Th><Th>Tarih</Th></tr></thead>
      <tbody>{data.referrals.map((r) => (<tr key={r.id}><Td strong className="tabular">{r.code}</Td><Td>{r.inviter}</Td><Td>{r.invitee}</Td>
        <Td><StatusBadge status={r.status} lang={lang} /></Td><Td>{r.fraudFlags.length ? r.fraudFlags.map((f) => <Badge key={f} tone="danger" className="mr-1">{f}</Badge>) : <span className="text-muted">—</span>}</Td>
        <Td>{r.createdAt ? shortDate(r.createdAt, lang) : "—"}</Td></tr>))}</tbody></Table>
  </Wrap>;

  if (section === "bonusRules") return <BonusRules data={data} lang={lang} act={act} />;

  if (section === "ads") return <Wrap title="Reklam paketleri ve yayınlar" desc="Site içi reklam ve kampanyalar abonelik paketine dahildir (ek ücret yok). İşletmenin yayınladığı AI reklamları burada görünür; form talepleri onayını bekler. Gösterilmeyen reklam raporlanmaz.">
    <Table><thead><tr><Th>Reklam</Th><Th>İşletme</Th><Th>Yerleşim</Th><Th>Gösterim</Th><Th>Tıklama</Th><Th>CTR</Th><Th>Durum</Th><Th right>İşlem</Th></tr></thead>
      <tbody>{data.ads.map((a) => (<tr key={a.id}><Td strong>{a.name}{a.source === "AI_CONTENT" ? <Badge tone="accent" className="ml-2">AI · site içi</Badge> : null}{a.adBody ? <span className="mt-0.5 block max-w-[34ch] truncate text-[0.72rem] font-normal text-muted">{a.adBody}</span> : null}</Td><Td>{a.businessName}</Td><Td>{a.placement}</Td><Td right>{num(a.impressions, lang)}</Td><Td right>{num(a.clicks, lang)}</Td>
        <Td right>{pct(a.impressions ? a.clicks / a.impressions : 0, 2)}</Td><Td><StatusBadge status={a.status} lang={lang} /></Td>
        <Td right><span className="inline-flex gap-1.5">
          <Button size="sm" onClick={() => ask("Reklamı yayınla", `${a.name} yayına alınacak.`, () => act({ action: "ad_status", id: a.id, status: "ACTIVE" }, "Reklam aktif"))}>Yayınla</Button>
          <Button size="sm" variant="secondary" onClick={() => void act({ action: "ad_status", id: a.id, status: "ENDED" }, "Reklam durduruldu")}>Durdur</Button>
        </span></Td></tr>))}</tbody></Table>
    <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
  </Wrap>;

  if (section === "ai") return <Wrap title="AI pazarlama hizmetleri" desc="Sağlayıcı, model ve limitler. Anahtarlar tarayıcıya gönderilmez.">
    <LlmProviders rows={data.llmProviders} act={act} />
    <div className="grid gap-4 lg:grid-cols-2">
      {data.aiSettings.map((s) => (
        <Card key={s.id}><p className="tabular text-[0.72rem] font-semibold uppercase tracking-[0.12em] text-muted">{s.key}</p>
          <p className="mt-1.5 text-[0.92rem] font-semibold text-ink">{s.key.toLowerCase().includes("key") ? "•••••••• (sunucu tarafında)" : s.value}</p>
          <p className="mt-1 text-[0.8rem] leading-relaxed text-muted">{s.description}</p></Card>
      ))}
    </div>
    <div className="mt-6"><Table><thead><tr><Th>İçerik</Th><Th>İşletme</Th><Th>Tür</Th><Th>Durum</Th><Th>Tarih</Th></tr></thead>
      <tbody>{data.contents.map((x) => (<tr key={x.id}><Td strong>{x.title}</Td><Td>{x.businessName}</Td><Td>{x.kind}</Td><Td><StatusBadge status={x.status} lang={lang} /></Td><Td>{x.createdAt ? shortDate(x.createdAt, lang) : "—"}</Td></tr>))}</tbody></Table></div>
  </Wrap>;

  if (section === "fees") return <Wrap title="Hizmet bedeli kuralları" desc="Kural değişince geçmiş faturalar değişmez; her faturada uygulanan oran dondurulur.">
    <Table><thead><tr><Th>İşletme</Th><Th>Hizmet türü</Th><Th>Tür</Th><Th right>Tutar / Oran</Th><Th>Hesaplama</Th><Th>Aktif</Th></tr></thead>
      <tbody>{data.feeRules.map((f) => (<tr key={f.id}><Td strong>{f.businessName}</Td><Td>{f.serviceType}{f.packageCode ? ` · ${f.packageCode}` : ""}</Td><Td>{f.kind === "FIXED" ? "Sabit" : "Yüzde"}</Td>
        <Td right className="tabular">{f.kind === "FIXED" ? money(f.amountCents, currency, lang) : pct(f.rate, 1)}</Td><Td>{f.calculationBase}</Td>
        <Td><Toggle checked={f.active} onChange={() => void act({ action: "fee_rule_update", id: f.id, amountCents: f.amountCents, rate: f.rate, active: !f.active }, "Kural güncellendi")} label="Aktif" /></Td></tr>))}</tbody></Table>
  </Wrap>;

  /* Faturalama / cari hesap: fatura kaydı formu, ödeme durumları, ekstre ve bakiye listesi. */
  if (section === "invoices") return <InvoicesView data={data} lang={lang} currency={currency} />;
  if (section === "statement") return <StatementView data={data} lang={lang} currency={currency} />;
  if (section === "balances") return <BalancesView data={data} lang={lang} currency={currency} />;

  /* FAZ 12A — platform sipariş izleme (sesli asistan/web; ödeme kapıda). */
  if (section === "orders") {
    const perPage = 12;
    const pages = Math.max(1, Math.ceil(data.orders.length / perPage));
    const safePage = Math.min(page, pages);
    const rows = data.orders.slice((safePage - 1) * perPage, safePage * perPage);
    return (
      <Wrap title="Siparişler" desc="Sesli asistan ve web sipariş talepleri (tüm işletmeler). Ödeme kapıda müşteri ile işletme arasında yapılır; DampingVar ödeme almaz ve tahsil etmez.">
        {data.orders.length ? (
          <>
            <Table>
              <thead><tr><Th>İşletme</Th><Th>Müşteri</Th><Th>Kalemler</Th><Th right>Tutar</Th><Th>Ödeme</Th><Th>Teslimat</Th><Th>Kaynak</Th><Th>Durum</Th><Th>Tarih</Th></tr></thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.id}>
                    <Td strong>{o.businessName}</Td>
                    <Td>{o.customerName}<br /><span className="text-[0.76rem] text-muted">{o.customerPhone}</span></Td>
                    <Td><span className="text-[0.8rem]">{o.items.map((it) => `${it.qty ?? 1}× ${it.name}${Array.isArray((it as { options?: unknown }).options) && ((it as { options?: unknown[] }).options)?.length ? ` [${((it as { options?: Array<{ name?: string; wanted?: boolean }> }).options ?? []).map((op) => `${op.name}${op.wanted === false ? " ✕" : ""}`).join(", ")}]` : ""}`).join(", ")}</span></Td>
                    <Td right>
                      <span className="tabular">{money(o.totalCents, currency, lang)}</span>
                      {/* FAZ 12C — döküm (indirim/KDV varsa). */}
                      {(o as { discountCents?: number }).discountCents || (o as { kdvCents?: number }).kdvCents ? (
                        <span className="mt-0.5 block text-[0.7rem] tabular text-muted">
                          matrah {Math.round(((o as { subtotalCents?: number }).subtotalCents ?? o.totalCents) / 100)} ₺
                          {((o as { discountCents?: number }).discountCents ?? 0) > 0 ? ` · −${Math.round(((o as { discountCents?: number }).discountCents ?? 0) / 100)} ₺` : ""}
                          {" · "}+{Math.round(((o as { kdvCents?: number }).kdvCents ?? 0) / 100)} ₺ KDV
                        </span>
                      ) : null}
                    </Td>
                    <Td>{o.deliveryType === "PAKET_SERVIS" ? (o.paymentMethod === "CARD_DOOR" ? "Kapıda kart" : "Kapıda nakit") : (o.paymentMethod === "CARD_DOOR" ? "İş yerinde kart" : "İş yerinde nakit")}</Td>
                    <Td>{o.deliveryType === "GEL_AL" ? <Badge tone="positive">Gel-al</Badge> : o.deliveryType === "REZERVE" ? <Badge tone="accent">Rezerve</Badge> : <Badge tone="neutral">Paket servis</Badge>}{o.deliveryType === "REZERVE" && o.reservedAt ? <span className="tabular ml-1 text-[0.74rem] text-muted">saat {new Date(o.reservedAt).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span> : null}</Td>
                    <Td>{o.source === "VOICE" ? <Badge tone="accent">Sesli</Badge> : <Badge tone="neutral">Web</Badge>}</Td>
                    <Td><Badge tone={o.status === "NEW" ? "warning" : o.status === "COMPLETED" ? "positive" : ["REJECTED", "CANCELLED"].includes(o.status) ? "neutral" : "accent"}>{o.status}</Badge></Td>
                    <Td>{shortDate(new Date(o.createdAt))}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={safePage} pages={pages} onPage={setPage} />
          </>
        ) : <Notice tone="neutral">Henüz sipariş yok.</Notice>}
      </Wrap>
    );
  }

  if (section === "analytics") return <Wrap title="Platform analitiği" desc="Olay türleri ayrı ölçülür; tıklama ile doğrulanmış kullanım aynı metrik değildir.">
    <Card><HBarsInline rows={Object.entries(c.events).map(([k, v]) => ({ label: k, value: v as number }))} /></Card>
    <div className="mt-6 grid gap-4 sm:grid-cols-3">
      <Kpi label="QR okutma → doğrulanmış" value={c.qrScans ? Number(((c.verifiedUsage / c.qrScans) * 100).toFixed(1)) : 0} unit="%" />
      <Kpi label="Doğrulanmış kullanım" value={c.verifiedUsage} />
      <Kpi label="Bonus (kullanılabilir)" value={c.bonusAvailable} />
    </div>
  </Wrap>;

  if (section === "fraud") return <Wrap title="Fraud ve kötüye kullanım" desc="Self-referral, aynı cihaz, olağandışı sıklık sinyalleri.">
    {data.fraud.length === 0 ? <EmptyState icon={<Icon.shield size={22} />} title="Açık inceleme yok" /> : (
      <div className="space-y-3">{data.fraud.map((f) => (
        <Card key={f.id}><div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="font-semibold text-ink">{f.reason}</p><p className="mt-1 text-[0.8rem] text-muted">{f.userName} · {f.createdAt ? shortDate(f.createdAt, lang) : ""}</p>
            <div className="mt-2 flex gap-1.5">{f.signals.map((s) => <Badge key={s} tone="danger">{s}</Badge>)}</div></div>
          <div className="flex items-center gap-2"><StatusBadge status={f.status} lang={lang} />
            {f.status === "OPEN" ? <>
              <Button size="sm" variant="secondary" onClick={() => void act({ action: "fraud_resolve", id: f.id, status: "CLEARED" }, "İnceleme kapatıldı")}>Temizle</Button>
              <Button size="sm" variant="danger" onClick={() => ask("Kaydı engelle", "İlgili bonus/işlem incelemeye alınır.", () => act({ action: "fraud_resolve", id: f.id, status: "BLOCKED" }, "Engellendi"))}>Engelle</Button>
            </> : null}</div></div></Card>))}</div>
    )}
    <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
  </Wrap>;

  if (section === "settings") return <PkgSettings data={data} lang={lang} act={act} />;
  if (section === "kdvRates") return <KdvRatesAdmin data={data} lang={lang} act={act} />;

  if (section === "affiliateOffers") {
    const cats = Array.from(new Set(affiliate.offers.map((o) => o.category)));
    const hasSample = affiliate.offers.some((o) => o.isSample);
    return <Wrap title="Affiliate fırsatları"
      desc="Referral/entegrasyon bağlantısını siz tanımlarsınız. Aktif fırsatlar anasayfada ve Online Fırsatlar menüsünde görünür."
      action={<Button icon={<Icon.plus size={15} />} onClick={() => setOfferDlg({ offer: null })}>Yeni affiliate fırsatı</Button>}>
      {affiliate.networks.length === 0 ? (
        <Notice tone="warning" icon={<Icon.alert size={16} />} className="mb-5">
          Henüz ağ/marka entegrasyonu yok. Komisyon raporu alabilmek için önce <strong>Affiliate Ağ Durumu</strong> bölümünden bir ağ (iadeal benzeri platform) veya doğrudan marka ekleyin.
        </Notice>
      ) : null}
      {hasSample ? (
        <Notice tone="warning" icon={<Icon.alert size={16} />} className="mb-5">
          “örnek” etiketli kayıtlar demo içeriktir; gerçek bir markanın aktif teklifi değildir. Gerçek fırsatı eklediğinizde bu kayıtları “Süresi doldu” yapın veya silin.
        </Notice>
      ) : null}
      {affiliate.offers.length === 0 ? (
        <EmptyState icon={<Icon.external size={22} />} title="Henüz affiliate fırsatı yok" desc="“Yeni affiliate fırsatı” ile ilk marka teklifini ve referral bağlantısını tanımlayın."
          action={<Button onClick={() => setOfferDlg({ offer: null })} icon={<Icon.plus size={15} />}>Yeni affiliate fırsatı</Button>} />
      ) : (
        <Table className="[&_table]:min-w-[1120px]">
          <thead><tr><Th>Görsel</Th><Th>Video</Th><Th>Fırsat</Th><Th>Satıcı / Marka</Th><Th>Kategori</Th><Th>Ağ / Entegrasyon</Th><Th right>Gösterim</Th><Th right>Tıklama</Th><Th right>Dönüşüm</Th><Th>Durum</Th><Th right>İşlem</Th></tr></thead>
          <tbody>{affiliate.offers.map((o) => (<tr key={o.id}>
            <Td>{o.imageUrl ? <img src={o.imageUrl} alt="" className="h-12 w-16 rounded-[3px] border border-line object-cover" /> : <span className="flex h-12 w-16 items-center justify-center rounded-[3px] border-2 border-dashed border-line text-muted-2"><Icon.image size={16} /></span>}</Td>
            <Td>{o.videoUrl ? <a href={o.videoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent" aria-label="Videoyu aç"><Icon.play size={14} /> var</a> : <span className="text-muted-2">—</span>}</Td>
            <Td strong><a className="link-sweep text-accent" href={`/firsat/${o.slug}`}>{o.title}</a>{o.isSample ? <span className="ml-2"><Badge tone="warning">örnek</Badge></span> : null}{o.isSponsored ? <span className="ml-2"><Badge tone="neutral">sponsorlu</Badge></span> : null}</Td>
            <Td>{o.merchant}{o.brand !== o.merchant ? <span className="block text-[0.74rem] text-muted">{o.brand}</span> : null}</Td>
            <Td>{o.category} · {o.country}</Td>
            <Td>{o.networkId ? o.networkName : <span className="text-muted-2">ağ yok</span>} <Badge tone={o.networkStatus === "CONNECTED" ? "positive" : "warning"}>{o.networkStatus}</Badge>
              <span className="block text-[0.72rem] text-muted">{INTEGRATION_LABEL[o.integrationType as IntegrationType] ?? o.integrationType}{o.trackingUrl ? " · referral ✓" : " · referral yok"}</span></Td>
            <Td right>{num(o.impressions, lang)}</Td><Td right>{num(o.clicks, lang)}</Td><Td right>{o.conversions}</Td>
            <Td><StatusBadge status={o.status} lang={lang} /></Td>
            <Td right><span className="inline-flex flex-wrap justify-end gap-1.5">
              <Button size="sm" variant="secondary" icon={<Icon.edit size={13} />} onClick={() => setOfferDlg({ offer: o })}>Düzenle</Button>
              <Button size="sm" variant="secondary" onClick={() => void affCall({ action: "offer-status", id: o.id, status: o.status === "ACTIVE" ? "PAUSED" : "ACTIVE" }, "Fırsat durumu güncellendi")}>{o.status === "ACTIVE" ? "Duraklat" : "Aktifleştir"}</Button>
              <Button size="sm" variant="danger" icon={<Icon.trash size={13} />} onClick={() => ask("Fırsat silinsin mi?", `${o.title}. Tıklama/dönüşüm kaydı olan fırsatlar silinemez; bunun yerine “Süresi doldu” yapın.`, async () => { await affCall({ action: "offer-delete", id: o.id }, "Fırsat silindi"); })}>Sil</Button>
            </span></Td></tr>))}</tbody></Table>
      )}
      <OfferDialog open={!!offerDlg} onClose={() => setOfferDlg(null)} offer={offerDlg?.offer ?? null} networks={affiliate.networks} categories={cats} />
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
    </Wrap>;
  }

  if (section === "affiliateNetworks") return <Wrap title="Affiliate ağ ve marka entegrasyonları"
    desc="iadeal benzeri platformlar veya doğrudan marka siteleri. Bağlantı kurulmamışsa kurulum durumu gösterilir; sahte canlı entegrasyon gösterilmez."
    action={<Button icon={<Icon.plus size={15} />} onClick={() => setNetDlg({ network: null })}>Yeni ağ / marka</Button>}>
    {affiliate.networks.length === 0 ? (
      <EmptyState icon={<Icon.globe size={22} />} title="Henüz ağ veya marka entegrasyonu yok" desc="Ağ ekledikten sonra fırsatları bu ağa bağlayabilir, postback adresi üretebilirsiniz."
        action={<Button onClick={() => setNetDlg({ network: null })} icon={<Icon.plus size={15} />}>Yeni ağ / marka</Button>} />
    ) : (
      <div className="grid gap-4 lg:grid-cols-2">
        {affiliate.networks.map((n) => (
          <Card key={n.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="font-display text-[1.05rem] font-bold">{n.name}</p>
                <p className="mt-1 text-[0.82rem] text-muted">{n.kind === "DIRECT_BRAND" ? "Doğrudan marka" : "Platform / ağ"} · {n.reportingMethod ?? "—"} · {n.commissionModel ?? "—"}</p></div>
              <StatusBadge status={n.status === "CONNECTED" ? "ACTIVE" : n.status === "SUSPENDED" ? "BLOCKED" : "PENDING"} lang={lang} />
            </div>
            {n.notes ? <p className="mt-3 text-[0.86rem] leading-relaxed text-muted">{n.notes}</p> : null}
            <p className="tabular mt-2 text-[0.76rem] text-muted-2">Fırsat: {n.offerCount} · Tıklama parametresi: {n.clickParam} · Son senkron: {n.lastSyncAt ? shortDate(n.lastSyncAt, lang) : "hiç"}</p>
            {n.baseUrl ? <a href={n.baseUrl} target="_blank" rel="noopener noreferrer" className="link-sweep mt-1 inline-block text-[0.78rem] text-accent">{n.baseUrl.replace(/^https?:\/\//, "")}</a> : null}
            <div className="mt-4 flex flex-wrap gap-2">
              {["NOT_CONNECTED", "PENDING_CREDENTIALS", "CONNECTED", "SUSPENDED"].map((st) => (
                <Button key={st} size="sm" variant={n.status === st ? "primary" : "secondary"}
                  onClick={() => ask("Ağ durumu değişecek", `${n.name} → ${st}. Bu değişiklik denetim kaydına yazılır.`, async () => { await affCall({ action: "network-status", id: n.id, status: st }, "Ağ durumu güncellendi"); })}>{st}</Button>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2 border-t-2 border-dashed border-line pt-3">
              <Button size="sm" variant="secondary" icon={<Icon.edit size={13} />} onClick={() => setNetDlg({ network: n })}>Düzenle</Button>
              <Button size="sm" variant="secondary" icon={<Icon.lock size={13} />} onClick={() => setPbNet(n)}>Postback adresi</Button>
            </div>
          </Card>
        ))}
      </div>
    )}
    <NetworkDialog open={!!netDlg} onClose={() => setNetDlg(null)} network={netDlg?.network ?? null} />
    <PostbackDialog open={!!pbNet} onClose={() => setPbNet(null)} network={pbNet} />
    <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
  </Wrap>;

  if (section === "affiliateCommissions") return <Wrap title="Komisyon raporları ve yaşam döngüsü" desc="Tıklama → ağ raporu → bekleyen → onay/red → iade → ödendi. Bekleyen komisyon gelir değildir."
    action={<Button variant="secondary" icon={<Icon.plus size={15} />} disabled={affiliate.offers.length === 0} onClick={() => setManualOpen(true)}>Manuel komisyon kaydı</Button>}>
    <Card className="mb-5">
      <p className="mb-4 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Komisyon yaşam döngüsü</p>
      <Funnel steps={[
        { label: "İzlenen tıklama", value: affiliate.totals.clicks, measured: true },
        { label: "Satıcıya yönlendirme (onaylı çıkış)", value: affiliate.totals.outbound, measured: true },
        { label: "Ağ raporu alındı", value: affiliate.totals.reported, measured: true, note: "Rapor yoksa dönüşüm var sayılmaz." },
        { label: "Onay bekleyen komisyon", value: affiliate.totals.pending, measured: true, note: `${money(affiliate.totals.unconfirmedCents, currency, lang)} — doğrulanmamış` },
        { label: "Onaylanan komisyon", value: affiliate.totals.approved, measured: true },
        { label: "Ödenen komisyon", value: affiliate.totals.paid, measured: true, note: `${money(affiliate.totals.paidCents, currency, lang)}` },
        { label: "Reddedilen / iade edilen", value: affiliate.totals.rejected + affiliate.totals.reversed, measured: true },
      ]} formatValue={(v) => num(v, lang)} />
    </Card>
    {affiliate.conversions.length === 0 ? (
      <EmptyState icon={<Icon.receipt size={22} />} title="Henüz komisyon raporu yok" desc="Ağ postback'i veya manuel kayıt geldiğinde burada listelenir. Rapor yoksa dönüşüm var sayılmaz." />
    ) : (
      <Table><thead><tr><Th>Fırsat</Th><Th>Satıcı</Th><Th>Kaynak</Th><Th right>Tutar</Th><Th>Rapor</Th><Th>Durum</Th><Th right>Yaşam döngüsü</Th></tr></thead>
        <tbody>{affiliate.conversions.map((v) => (<tr key={v.id}>
          <Td strong>{v.offerTitle}</Td><Td>{v.merchant}</Td>
          <Td><Badge tone={v.source === "DEMO_SAMPLE" ? "warning" : "info"}>{v.source}</Badge>{v.networkReference ? <span className="tabular ml-2 text-[0.72rem] text-muted">{v.networkReference}</span> : null}</Td>
          <Td right><span className="tabular">{v.commissionCents != null ? money(v.commissionCents, v.currency as Currency, lang) : "—"}</span></Td>
          <Td>{v.reportedAt ? shortDate(v.reportedAt, lang) : "—"}</Td>
          <Td><StatusBadge status={v.status === "REPORTED" ? "SUBMITTED" : v.status} lang={lang} /></Td>
          <Td right><Select value={v.status} onChange={(e) => { const next = e.target.value; ask("Komisyon durumu", `${v.offerTitle} → ${next}. Ağ raporuna dayanmayan onay gelir yaratmaz.`, async () => { await affCall({ action: "conversion-status", id: v.id, status: next }, "Komisyon durumu güncellendi"); }); }} className="h-8 py-0 text-[0.76rem]">
            {["REPORTED", "PENDING", "APPROVED", "REJECTED", "REVERSED", "PAID"].map((st) => <option key={st} value={st}>{st}</option>)}
          </Select></Td></tr>))}</tbody></Table>
    )}
    <p className="mt-3 text-[0.78rem] text-muted">Demo kaynaklı kayıtlar <span className="tabular">DEMO_SAMPLE</span> olarak işaretlenir ve canlı ağ raporundan gelmiş gibi sunulmaz.</p>
    <ManualConversionDialog open={manualOpen} onClose={() => setManualOpen(false)} offers={affiliate.offers} />
    <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
  </Wrap>;

  return <Wrap title="Denetim kayıtları" desc="Kritik yönetici işlemleri izlenebilir şekilde saklanır.">
    <Table><thead><tr><Th>İşlem</Th><Th>Kim</Th><Th>Rol</Th><Th>Nesne</Th><Th>Tarih</Th></tr></thead>
      <tbody>{data.audit.map((a) => (<tr key={a.id}><Td strong>{a.action}</Td><Td>{a.actor}</Td><Td><Badge tone="neutral">{a.role}</Badge></Td><Td>{a.entityType ?? "—"}</Td><Td>{a.createdAt ? shortDate(a.createdAt, lang) : "—"}</Td></tr>))}</tbody></Table>
  </Wrap>;
}

function Wrap({ title, desc, children, action }: { title: string; desc?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return <div><DashSectionHead title={title} desc={desc} action={action} />{children}</div>;
}

function HBarsInline({ rows }: { rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return <ul className="space-y-2.5">{rows.map((r) => (<li key={r.label}>
    <div className="flex items-baseline justify-between text-[0.82rem]"><span className="text-ink-700">{r.label}</span><span className="tabular font-semibold">{num(r.value)}</span></div>
    <div className="mt-1 h-2 overflow-hidden rounded-full bg-canvas-2"><div className="bar-grow h-full rounded-full bg-ink-700" style={{ width: `${(r.value / max) * 100}%`, transformOrigin: "left" }} /></div></li>))}</ul>;
}

function ConfirmDialog({ confirm, onClose }: { confirm: { title: string; desc: string; run: () => Promise<void> } | null; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return <Dialog open={!!confirm} onClose={onClose} title={confirm?.title ?? ""} desc={confirm?.desc}
    footer={<><Button variant="secondary" onClick={onClose}>Vazgeç</Button>
      <Button loading={busy} onClick={async () => { if (!confirm) return; setBusy(true); await confirm.run(); setBusy(false); onClose(); }}>Onayla ve uygula</Button></>}>
    <Notice tone="warning" icon={<Icon.alert size={16} />}>Bu işlem denetim kaydına yazılır ve geri alınması ek işlem gerektirebilir.</Notice>
  </Dialog>;
}

const LLM_LABEL: Record<string, string> = { gemini: "Gemini (Google)", claude: "Claude (Anthropic)", openai: "ChatGPT (OpenAI)", openrouter: "OpenRouter" };
const LLM_MODEL_HINT: Record<string, string> = {
  gemini: "Örn. gemini-3.8-flash", claude: "Örn. claude-sonnet-5-5", openai: "Örn. gpt-4o-mini", openrouter: "Örn. anthropic/claude-sonnet-4.5",
};

/** AI sağlayıcıları: API anahtarı (yalnızca yazılır, geri okunmaz) + model + aktif/pasif. Anahtar tarayıcıya gönderilmez. */
function LlmProviders({ rows, act }: { rows: AdminData["llmProviders"]; act: (b: Record<string, unknown>, m: string) => Promise<void> }) {
  const toast = useToast();
  const ids = ["gemini", "claude", "openai", "openrouter"];
  return (
    <div className="mb-6">
      <p className="mb-1 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Yapay zekâ sağlayıcıları</p>
      <p className="mb-3 text-[0.82rem] leading-relaxed text-muted">
        Anahtar girip Kaydet’e bas; istediğin sağlayıcıyı aktif/pasif yapabilirsin. Anahtarlar şifrelenerek saklanır, bir daha gösterilmez (yalnızca son 4 hane). Birden fazla sağlayıcı aktif olabilir; işletmelere AI metin uyarlamasında sırayla Claude, Gemini, ChatGPT, OpenRouter denenir. Sunucuda <code className="rounded bg-canvas px-1">LLM_KEY_SECRET</code> ortam değişkeni (en az 16 karakter) tanımlı olmalıdır.
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        {ids.map((id) => {
          const r = rows.find((x) => x.provider === id);
          return <LlmCard key={id} id={id} row={r} act={act} toast={toast} />;
        })}
      </div>
    </div>
  );
}

function LlmCard({ id, row, act, toast }: { id: string; row?: AdminData["llmProviders"][number]; act: (b: Record<string, unknown>, m: string) => Promise<void>; toast: ReturnType<typeof useToast> }) {
  const [key, setKey] = useState("");
  const [model, setModel] = useState(row?.model ?? "");
  const [enabled, setEnabled] = useState(row?.enabled ?? false);
  const [busy, setBusy] = useState<"save" | "test" | null>(null);
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <p className="font-display text-[1rem] font-bold">{LLM_LABEL[id]}</p>
        <div className="flex items-center gap-2">
          <Badge tone={enabled && row?.hasKey ? "positive" : "neutral"}>{enabled && row?.hasKey ? "Aktif" : "Pasif"}</Badge>
          <Toggle checked={enabled} onChange={setEnabled} label={`${LLM_LABEL[id]} aktif`} />
        </div>
      </div>
      <div className="mt-3 grid gap-3">
        <Field label="API anahtarı" hint={row?.hasKey ? `Kayıtlı: •••• ${row.last4 ?? ""} — değiştirmek için yeni anahtarı yaz, boş bırakırsan korunur.` : "Henüz anahtar kaydedilmedi."}>
          <Input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={row?.hasKey ? "••••••••••••" : "API anahtarını yapıştır"} />
        </Field>
        <Field label="Model"><Input value={model} onChange={(e) => setModel(e.target.value)} placeholder={LLM_MODEL_HINT[id]} /></Field>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" loading={busy === "save"} onClick={async () => {
          setBusy("save");
          await act({ action: "llm_save", provider: id, apiKey: key || undefined, model, enabled }, "Sağlayıcı kaydedildi");
          setBusy(null);
        }}>Kaydet</Button>
        <Button size="sm" variant="secondary" disabled={!row?.hasKey} loading={busy === "test"} onClick={async () => {
          setBusy("test");
          const res = await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "llm_test", provider: id }) });
          const j = await res.json().catch(() => ({ ok: false }));
          toast.push(j.ok ? { title: "Bağlantı başarılı", desc: `Yanıt: ${j.reply}`, tone: "positive" } : { title: j.error ?? "Bağlantı başarısız", tone: "danger" });
          setBusy(null);
        }}>Bağlantıyı dene</Button>
      </div>
    </Card>
  );
}

function BonusRules({ data, lang, act }: { data: AdminData; lang: Lang; act: (b: Record<string, unknown>, m: string) => Promise<void> }) {
  return <Wrap title="Damping Bonus kuralları" desc="Bonus; mağazaya bağlı indirim hakkıdır. Nakit, cüzdan bakiyesi veya ortak puan değildir.">
    <Notice tone="info" icon={<Icon.info size={16} />} className="mb-5">
      Kazanım yalnızca işletme tarafından doğrulanmış alışverişten sonra oluşur. Bonus hangi mağazada kazanıldıysa yalnızca orada kullanılabilir; devredilemez, nakde çevrilemez.
    </Notice>
    <div className="grid gap-4 lg:grid-cols-2">
      {data.policies.map((p) => <PolicyCard key={p.id} p={p} lang={lang} act={act} />)}
    </div>
    <div className="mt-6"><Table><thead><tr><Th>Müşteri</Th><Th>Mağaza</Th><Th right>Değer</Th><Th>Durum</Th><Th>Son geçerlilik</Th></tr></thead>
      <tbody>{data.bonuses.map((b) => (<tr key={b.id}><Td strong>{b.userName}</Td><Td>{b.businessName}</Td><Td right className="tabular">{money(b.valueCents, b.currency as Currency, lang)}</Td>
        <Td><StatusBadge status={b.status} lang={lang} /></Td><Td>{b.expiresAt ? shortDate(b.expiresAt, lang) : "—"}</Td></tr>))}</tbody></Table></div>
  </Wrap>;
}

function PolicyCard({ p, lang, act }: { p: AdminData["policies"][number]; lang: Lang; act: (b: Record<string, unknown>, m: string) => Promise<void> }) {
  const [f, setF] = useState({
    rewardKind: p.rewardKind, rewardCents: p.rewardCents / 100, rewardPercent: p.rewardPercent * 100,
    maxRewardCents: p.maxRewardCents / 100, minPurchaseCents: p.minPurchaseCents / 100, validDays: p.validDays,
    maxPerInviter: p.maxPerInviter, requiresVerification: p.requiresVerification, active: p.active,
  });
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div><p className="tabular text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-muted">{p.key}</p>
          <p className="mt-1 font-display text-[1.02rem] font-bold">{p.businessName}</p></div>
        <Badge tone={p.active ? "positive" : "neutral"}>{p.active ? "Aktif" : "Pasif"}</Badge>
      </div>
      <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault();
        await act({ action: "bonus_policy_update", id: p.id, ...f, rewardCents: Math.round(f.rewardCents * 100), rewardPercent: f.rewardPercent / 100, maxRewardCents: Math.round(f.maxRewardCents * 100), minPurchaseCents: Math.round(f.minPurchaseCents * 100) }, "Bonus politikası güncellendi");
      }}>
        <Field label="Ödül türü"><Select value={f.rewardKind} onChange={(e) => setF({ ...f, rewardKind: e.target.value })}><option value="FIXED">Sabit tutar</option><option value="PERCENT_OF_BASKET">Sepet yüzdesi</option></Select></Field>
        <Field label={f.rewardKind === "FIXED" ? "Ödül (birim)" : "Ödül yüzdesi"}>
          {f.rewardKind === "FIXED"
            ? <Input type="number" min={0} value={f.rewardCents} onChange={(e) => setF({ ...f, rewardCents: Number(e.target.value) })} />
            : <Input type="number" min={0} max={50} value={f.rewardPercent} onChange={(e) => setF({ ...f, rewardPercent: Number(e.target.value) })} />}
        </Field>
        <Field label="Üst sınır"><Input type="number" min={0} value={f.maxRewardCents} onChange={(e) => setF({ ...f, maxRewardCents: Number(e.target.value) })} /></Field>
        <Field label="Minimum alışveriş"><Input type="number" min={0} value={f.minPurchaseCents} onChange={(e) => setF({ ...f, minPurchaseCents: Number(e.target.value) })} /></Field>
        <Field label="Geçerlilik (gün)"><Input type="number" min={1} value={f.validDays} onChange={(e) => setF({ ...f, validDays: Number(e.target.value) })} /></Field>
        <Field label="Davet başına limit"><Input type="number" min={0} value={f.maxPerInviter} onChange={(e) => setF({ ...f, maxPerInviter: Number(e.target.value) })} /></Field>
        <div className="sm:col-span-2 flex flex-wrap gap-5">
          <Toggle checked={f.requiresVerification} onChange={(v) => setF({ ...f, requiresVerification: v })} label="Doğrulama zorunlu" />
          <span className="text-[0.82rem] text-ink-700">Doğrulama zorunlu {f.requiresVerification ? "açık" : "kapalı"}</span>
          <Toggle checked={f.active} onChange={(v) => setF({ ...f, active: v })} label="Politika aktif" />
          <span className="text-[0.82rem] text-ink-700">Politika {f.active ? "aktif" : "pasif"}</span>
        </div>
        <div className="sm:col-span-2"><Button type="submit" size="sm">Politikayı kaydet</Button></div>
      </form>
      <p className="mt-3 text-[0.76rem] leading-relaxed text-muted">Örnek gösterim: <QrPanel value={`BONUS-${p.key}`} size={0} /></p>
      <span className="sr-only">{lang}</span>
    </Card>
  );
}

function PkgSettings({ data, lang, act }: { data: AdminData; lang: Lang; act: (b: Record<string, unknown>, m: string) => Promise<void> }) {
  return <Wrap title="Paketler ve sistem ayarları" desc="Paket fiyatları yapılandırılabilir; koda gömülü değildir.">
    <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
      {data.packages.map((p) => <PackageCard key={p.id} p={p} lang={lang} act={act} />)}
    </div>
  </Wrap>;
}

/* FAZ 13 — Sektörel KDV oran yönetimi: politika tablosu + inceleme bekleyen işletmeler. */
function KdvRatesAdmin({ data, lang, act }: { data: AdminData; lang: Lang; act: (b: Record<string, unknown>, m: string) => Promise<void> }) {
  const [newRow, setNewRow] = useState({
    sectorKey: "restoran", category: "", rate: "", label: "", legalBasis: "", active: true, applyToSectorDefault: true,
  });
  const flagged = data.businesses.filter((b) => b.kdvNeedsReview || b.kdvRate == null);
  return <Wrap
    title="KDV oranları"
    desc="Sektör ve kategori bazlı KDV oranları buradan yönetilir; oranlar koda gömülü değildir. Mevzuat değişince güncelleyin ve 'sektör varsayılanı kullanan işletmelere uygula' ile dağıtın. Manuel/yönetici atanmış oranlar ezilmez; tüm değişiklikler denetim kaydına yazılır."
  >
    <Notice tone="info" icon={<Icon.info size={16} />} className="mb-4">
      İşletme içe aktarmada sektörü eşleşen işletmeye buradaki varsayılan oran atanır. Eşleşmeyen sektöre oran ATANMAZ; aşağıdaki inceleme listesinden elle atanır (kaynak &quot;admin&quot; olur, sonraki aktarımlarda korunur).
    </Notice>
    {data.kdvPolicies.length ? (
      <div className="grid gap-4 lg:grid-cols-2">
        {data.kdvPolicies.map((p) => <KdvPolicyCard key={p.id} p={p} lang={lang} act={act} />)}
      </div>
    ) : (
      <Notice tone="warning" className="mb-4">KDV politika tablosu boş (migration uygulanmamış olabilir). Aşağıdan politika ekleyebilirsiniz.</Notice>
    )}
    <Card className="mt-6">
      <p className="font-display text-[1rem] font-bold">Yeni politika ekle / güncelle</p>
      <p className="mt-1 text-[0.8rem] text-muted">Aynı sektör + kategori varsa güncellenir.</p>
      <form
        className="mt-3 grid gap-3 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          await act({ action: "kdv_policy_save", ...newRow }, "KDV politikası kaydedildi");
        }}
      >
        <Field label="Sektör anahtarı" hint="restoran / kafe / pastane / market …">
          <Input value={newRow.sectorKey} onChange={(e) => setNewRow({ ...newRow, sectorKey: e.target.value })} />
        </Field>
        <Field label="Kategori (boş = sektör varsayılanı)" hint="Ör. alkollu">
          <Input value={newRow.category} onChange={(e) => setNewRow({ ...newRow, category: e.target.value })} />
        </Field>
        <Field label="Oran (%)">
          <Input type="number" min={0} max={100} step="0.01" value={newRow.rate} onChange={(e) => setNewRow({ ...newRow, rate: e.target.value })} />
        </Field>
        <Field label="Etiket">
          <Input value={newRow.label} onChange={(e) => setNewRow({ ...newRow, label: e.target.value })} placeholder="Ör. Restoran — yiyecek ve içecek" />
        </Field>
        <Field label="Yasal dayanak" className="sm:col-span-2">
          <Input value={newRow.legalBasis} onChange={(e) => setNewRow({ ...newRow, legalBasis: e.target.value })} placeholder="Ör. KDVK m.28 / 2007/13033 BKK" />
        </Field>
        <div className="flex flex-wrap items-center gap-5 sm:col-span-2">
          <Toggle checked={newRow.active} onChange={(v) => setNewRow({ ...newRow, active: v })} label="Aktif" />
          <Toggle checked={newRow.applyToSectorDefault} onChange={(v) => setNewRow({ ...newRow, applyToSectorDefault: v })} label="Sektör varsayılanı kullanan işletmelere uygula" />
        </div>
        <div className="sm:col-span-2"><Button type="submit" size="sm">Kaydet</Button></div>
      </form>
    </Card>
    <div className="mt-6">
      <p className="font-display text-[1rem] font-bold">KDV incelemesi bekleyen işletmeler ({flagged.length})</p>
      {flagged.length ? (
        <Table>
          <thead><tr><Th>İşletme</Th><Th>Sektör</Th><Th>Mevcut oran</Th><Th>Kaynak</Th><Th>Oran ata</Th></tr></thead>
          <tbody>{flagged.map((b) => <FlaggedKdvRow key={b.id} b={b} act={act} />)}</tbody>
        </Table>
      ) : (
        <p className="mt-2 text-[0.82rem] text-muted">İnceleme bekleyen işletme yok.</p>
      )}
    </div>
  </Wrap>;
}

function KdvPolicyCard({ p, lang, act }: { p: AdminData["kdvPolicies"][number]; lang: Lang; act: (b: Record<string, unknown>, m: string) => Promise<void> }) {
  const [f, setF] = useState({
    sectorKey: p.sectorKey, category: p.category, rate: String(p.rate), label: p.label ?? "", legalBasis: p.legalBasis ?? "", active: p.active,
  });
  const [apply, setApply] = useState(false);
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-muted">
            {p.sectorKey} · {p.category === "" ? "sektör varsayılanı" : p.category}
          </p>
          <p className="tabular mt-1 font-display text-[1.02rem] font-bold">%{p.rate}</p>
          {p.updatedAt ? <p className="text-[0.72rem] text-muted">Son güncelleme: {shortDate(p.updatedAt, lang)}</p> : null}
        </div>
        <Badge tone={p.active ? "positive" : "neutral"}>{p.active ? "Aktif" : "Pasif"}</Badge>
      </div>
      <form
        className="mt-3 grid gap-3 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          await act({
            action: "kdv_policy_save", id: p.id, sectorKey: f.sectorKey, category: f.category, rate: f.rate,
            label: f.label, legalBasis: f.legalBasis, active: f.active,
            applyToSectorDefault: apply && f.category.trim() === "" && f.active,
          }, "KDV politikası güncellendi");
        }}
      >
        <Field label="Oran (%)">
          <Input type="number" min={0} max={100} step="0.01" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} />
        </Field>
        <Field label="Etiket">
          <Input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} />
        </Field>
        <Field label="Yasal dayanak" className="sm:col-span-2">
          <Input value={f.legalBasis} onChange={(e) => setF({ ...f, legalBasis: e.target.value })} />
        </Field>
        <div className="flex flex-wrap items-center gap-5 sm:col-span-2">
          <Toggle checked={f.active} onChange={(v) => setF({ ...f, active: v })} label="Aktif" />
          <Toggle checked={apply} onChange={setApply} label="Sektör varsayılanı kullanan işletmelere uygula" />
        </div>
        <div className="sm:col-span-2"><Button type="submit" size="sm">Kaydet</Button></div>
      </form>
    </Card>
  );
}

function FlaggedKdvRow({ b, act }: { b: AdminData["businesses"][number]; act: (b: Record<string, unknown>, m: string) => Promise<void> }) {
  const [rate, setRate] = useState("");
  return (
    <tr>
      <Td strong>{b.name}<span className="ml-2 text-[0.72rem] text-muted">{b.slug}</span></Td>
      <Td>{b.sectorKey || "—"}</Td>
      <Td className="tabular">{b.kdvRate == null ? "—" : `%${b.kdvRate}`}</Td>
      <Td>{b.kdvRateSource ?? "—"}</Td>
      <Td>
        <span className="inline-flex items-center gap-2">
          <Input type="number" min={0} max={100} step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="%" className="h-8 w-24 py-0 text-[0.8rem]" />
          <Button size="sm" disabled={rate.trim() === ""} onClick={() => void act({ action: "business_kdv_set", businessId: b.id, rate }, "İşletme KDV oranı atandı")}>Ata</Button>
        </span>
      </Td>
    </tr>
  );
}

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv = rows
    .map((r) => r.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function Reports({ data, lang, currency }: { data: AdminData; lang: Lang; currency: Currency }) {
  const toast = useToast();
  const c = data.counts;

  const campaignRows: (string | number)[][] = [
    ["kampanya", "isletme", "durum", "moderasyon", "gosterim", "tiklama"],
    ...data.campaigns.map((x) => [x.title, x.businessName, x.status, x.moderationStatus, x.views, x.clicks]),
  ];
  const usageRows: (string | number)[][] = [
    ["kampanya", "isletme", "musteri", "kanal", "durum", "okutulma"],
    ...data.usages.map((u) => [u.campaignTitle, u.businessName, u.customerName, u.channel, u.status, u.scannedAt ?? ""]),
  ];
  const feeRows: (string | number)[][] = [
    ["fatura", "isletme", "donem_baslangic", "donem_bitis", "ara_toplam", "vergi", "toplam", "durum", "para_birimi"],
    ...data.invoices.map((i) => [
      i.number, i.businessName, i.periodStart ?? "", i.periodEnd ?? "",
      (i.subtotalCents / 100).toFixed(2), (i.taxCents / 100).toFixed(2), (i.totalCents / 100).toFixed(2), i.status, i.currency,
    ]),
  ];

  function exportAll(name: string, rows: (string | number)[][]) {
    downloadCsv(name, rows);
    toast.push({ title: "Rapor indirildi", desc: `${name} · ${rows.length - 1} kayıt`, tone: "positive" });
  }

  return (
    <Wrap title="Raporlar" desc="Dönemsel operasyon raporları. Hizmet geliri ile müşteri indirimleri ayrı bölümlerde tutulur.">
      <Notice tone="info" icon={<Icon.info size={16} />} className="mb-5">
        Raporlarda yalnızca sistem tarafından toplanan olaylar yer alır. QR okutma sayısı doğrulanmış satış olarak
        raporlanmaz; tahmini değerler ayrıca işaretlenir.
      </Notice>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Toplam kampanya" value={c.campaigns} icon={<Icon.tag size={16} />} />
        <Kpi label="QR okutma" value={c.qrScans} icon={<Icon.qr size={16} />} />
        <Kpi label="Doğrulanmış kullanım" value={c.verifiedUsage} icon={<Icon.verified size={16} />} />
        <Kpi label="Faturalanan hizmet bedeli" value={c.billed / 100} unit={currency} icon={<Icon.receipt size={16} />} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {[
          { key: "campaigns", title: "Kampanya performansı", desc: "Kampanya bazında durum, gösterim ve tıklama.", rows: campaignRows, file: "dampingvar-kampanya-raporu.csv" },
          { key: "usages", title: "QR ve kullanım kayıtları", desc: "Okutma, gönderim, doğrulama ve kanal bilgisi.", rows: usageRows, file: "dampingvar-qr-kullanim-raporu.csv" },
          { key: "fees", title: "Hizmet bedeli faturaları", desc: "Dönem, ara toplam, vergi, toplam ve tahsilat durumu.", rows: feeRows, file: "dampingvar-hizmet-fatura-raporu.csv" },
        ].map((r) => (
          <Card key={r.key}>
            <p className="font-display text-[1.02rem] font-bold">{r.title}</p>
            <p className="mt-1.5 text-[0.84rem] leading-relaxed text-muted">{r.desc}</p>
            <p className="tabular mt-3 text-[0.8rem] text-muted">{r.rows.length - 1} kayıt · {shortDate(new Date(), lang)}</p>
            <Button size="sm" variant="secondary" className="mt-4 w-full" icon={<Icon.upload size={14} />} onClick={() => exportAll(r.file, r.rows)}>
              CSV indir
            </Button>
          </Card>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <p className="mb-4 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">İşletme bazında doğrulanmış kullanım</p>
          <HBarsInline
            rows={data.businesses.map((b) => ({
              label: b.name,
              value: data.usages.filter((u) => u.businessName === b.name && u.status === "VERIFIED").length,
            }))}
          />
        </Card>
        <Card>
          <p className="mb-4 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Bonus durum dağılımı</p>
          <HBarsInline
            rows={["AVAILABLE", "PENDING_VERIFICATION", "USED", "EXPIRED", "REJECTED", "CANCELLED"].map((s) => ({
              label: s,
              value: data.bonuses.filter((b) => b.status === s).length,
            }))}
          />
          <p className="mt-4 text-[0.78rem] leading-relaxed text-muted">
            Damping Bonus mağazaya bağlı indirim hakkıdır; platformun finansal borcu veya müşteri bakiyesi değildir.
          </p>
        </Card>
      </div>
    </Wrap>
  );
}

function PackageCard({ p, lang, act }: { p: AdminData["packages"][number]; lang: Lang; act: (b: Record<string, unknown>, m: string) => Promise<void> }) {
  const [price, setPrice] = useState(p.priceMonthlyCents / 100);
  const [quota, setQuota] = useState(p.aiQuotaMonthly);
  // Sipariş kotası: boş = tanımsız (sınırlama yok). Birim fiyat boşsa bakiye eklenemez.
  const [orderQuota, setOrderQuota] = useState(p.orderQuotaMonthly == null ? "" : String(p.orderQuotaMonthly));
  const [orderUnit, setOrderUnit] = useState(p.orderUnitPriceCents == null ? "" : String(p.orderUnitPriceCents / 100));
  const [orderMin, setOrderMin] = useState(p.orderTopupMinQty);
  return (
    <Card>
      <p className="font-display text-[1.02rem] font-bold">{p.name}</p>
      <p className="tabular mt-1 text-[0.76rem] text-muted">{p.code}</p>
      <p className="tabular mt-2 text-[1.35rem] font-semibold">{money(p.priceMonthlyCents, "TRY", lang)}</p>
      <ul className="mt-3 space-y-1.5">{p.features.slice(0, 5).map((f) => <li key={f} className="flex gap-1.5 text-[0.8rem] text-ink-700"><Icon.check size={13} className="mt-0.5 shrink-0 text-positive" />{f}</li>)}</ul>
      <form className="mt-4 grid gap-3" onSubmit={async (e) => { e.preventDefault(); await act({ action: "package_update", code: p.code, priceMonthlyCents: Math.round(price * 100), aiQuotaMonthly: quota, orderQuotaMonthly: orderQuota.trim() === "" ? null : Number(orderQuota), orderUnitPriceCents: orderUnit.trim() === "" ? null : Math.round(Number(orderUnit) * 100), orderTopupMinQty: orderMin, active: p.active }, "Paket güncellendi"); }}>
        <Field label="Aylık fiyat (TRY)"><Input type="number" min={0} value={price} onChange={(e) => setPrice(Number(e.target.value))} /></Field>
        <Field label="Aylık AI kotası"><Input type="number" min={0} value={quota} onChange={(e) => setQuota(Number(e.target.value))} /></Field>
        <Field label="Aylık sipariş kotası (adet)"><Input type="number" min={0} value={orderQuota} placeholder="Boş = sınırsız" onChange={(e) => setOrderQuota(e.target.value)} /></Field>
        <Field label="Ek sipariş birim fiyatı (TRY)"><Input type="number" min={0} step="0.01" value={orderUnit} placeholder="Boş = bakiye eklenemez" onChange={(e) => setOrderUnit(e.target.value)} /></Field>
        <Field label="Bakiye en az adet (ve katları)"><Input type="number" min={1} value={orderMin} onChange={(e) => setOrderMin(Math.max(1, Number(e.target.value) || 1))} /></Field>
        <Button type="submit" size="sm" variant="secondary">Kaydet</Button>
      </form>
    </Card>
  );
}
