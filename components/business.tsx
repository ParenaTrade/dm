"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AreaLine, Badge, BarChart, Button, Card, Checkbox, Dialog, Donut, EmptyState, Field, Funnel, HBars,
  Icon, Input, Kpi, Notice, Progress, QrPanel, Select, Table, Tabs, Td, Textarea, Th, Toggle, VideoModule, useToast,
} from "@/components/ds";
import { DashSectionHead, StatusBadge, type NavItem } from "@/components/Dash";
import { makeT } from "@/lib/i18n";
import { CAMPAIGN_TEMPLATES, applyCampaignTemplate, type CampaignTemplate } from "@/lib/campaignTemplates";
import { businessZone, DAY_NAMES, daysUntil, money, num, pct, relative, shortDate, zonedClock, type Currency, type Lang } from "@/lib/money";
import type { getBusinessData } from "@/lib/queries";
import { getBrowserSupabase } from "@/lib/supabase/client";
import OrderQuotaPanel from "@/components/OrderQuotaPanel";
import { canTakeOrder } from "@/lib/orderQuota";
import { KDV_RATE_OPTIONS } from "@/lib/kdv";
import { buildOrderKdvReport, type KdvReportPreset } from "@/lib/kdv-report";

export type BusinessData = Awaited<ReturnType<typeof getBusinessData>>;
type NonNull<T> = T extends null ? never : T;
type BD = NonNull<BusinessData>;

export const BUSINESS_NAV: NavItem[] = [
  { key: "overview", label: "Genel Bakış", icon: <Icon.chart size={16} />, group: "İşletme" },
  { key: "profile", label: "İşletme Profili", icon: <Icon.store size={16} />, group: "İşletme" },
  { key: "products", label: "Ürünler", icon: <Icon.tag size={16} />, group: "İşletme" },
  { key: "campaigns", label: "Kampanyalar", icon: <Icon.tag size={16} />, group: "Pazarlama" },
  { key: "qr", label: "QR Kampanyaları", icon: <Icon.qr size={16} />, group: "Pazarlama" },
  { key: "traffic", label: "Müşteri Trafiği", icon: <Icon.users size={16} />, group: "Pazarlama" },
  { key: "referrals", label: "Yönlendirme Etkinliği", icon: <Icon.share size={16} />, group: "Pazarlama" },
  { key: "orders", label: "Siparişler", icon: <Icon.receipt size={16} />, group: "Operasyon" },
  { key: "advertising", label: "Reklam", icon: <Icon.megaphone size={16} />, group: "Pazarlama" },
  { key: "ai", label: "AI Pazarlama", icon: <Icon.spark size={16} />, group: "AI" },
  { key: "growth", label: "28 Günlük Program", icon: <Icon.calendar size={16} />, group: "AI" },
  { key: "studio", label: "Video ve İçerik Stüdyosu", icon: <Icon.video size={16} />, group: "AI" },
  { key: "analytics", label: "Analitik", icon: <Icon.eye size={16} />, group: "AI" },
  { key: "plans", label: "Planlar ve Hizmetler", icon: <Icon.layers size={16} />, group: "Faturalandırma" },
  { key: "invoices", label: "Faturalar", icon: <Icon.receipt size={16} />, group: "Faturalandırma" },
  { key: "talepler", label: "Talepler ve Canlı Destek", icon: <Icon.users size={16} />, group: "Operasyon" },
  { key: "profil", label: "İşletme Bilgilerim", icon: <Icon.layers size={16} />, group: "Operasyon" },
  { key: "site", label: "Web Sitem", icon: <Icon.layers size={16} />, group: "Operasyon" },
  { key: "settings", label: "Ayarlar", icon: <Icon.settings size={16} />, group: "Faturalandırma" },
];

const EMPTY = {
  title: "", description: "", terms: "", type: "PERCENT", discountPercent: 15, discountAmountCents: 0,
  minBasketCents: 0, currency: "TRY", startsAt: "", endsAt: "", timeStart: "", timeEnd: "",
  eligibleItems: "", exclusions: "", imageUrl: "", perCustomerLimit: 2, usageLimit: 500, qrEnabled: true,
  // FAZ 12C-3 — kapsam ÇOKLU: her sipariş tipi ve ödeme yöntemi ayrı ayrı işaretlenir
  // (boş dizi kalmaz — doğrulama en az birini şart koşar; varsayılan: hepsi).
  serviceModes: ["GEL_AL", "REZERVE", "PAKET_SERVIS"] as string[],
  paymentScope: ["CASH_DOOR", "CARD_DOOR"] as string[],
};

/* İSTEK (a): işletme sahibi işletme profilini EKSİKSİZ doldurmalı.
 * Zorunlu alanlar — istemci doğrulaması, eksiklik ölçer ve kampanya kapısı bu listeden türetilir;
 * sunucu tarafında birebir karşılığı lib/data/supabase-actions.ts'tedir (requireCompleteProfile). */
const PROFILE_REQUIRED = [
  { key: "name", label: "İşletme adı" },
  { key: "subCategory", label: "Alt kategori" },
  { key: "phone", label: "Telefon" },
  { key: "address", label: "Adres" },
  { key: "description", label: "Kısa açıklama" },
] as const;
const PROFILE_OPTIONAL = [
  { key: "whatsapp", label: "WhatsApp" },
  { key: "instagram", label: "Instagram" },
  { key: "website", label: "Web sitesi" },
  { key: "story", label: "İşletme hikâyesi" },
] as const;
type ProfileFieldKey = (typeof PROFILE_REQUIRED)[number]["key"] | (typeof PROFILE_OPTIONAL)[number]["key"];
type ProfileForm = Record<ProfileFieldKey, string>;
/** Eksik ZORUNLU profil alanlarının etiketleri (kampanya kapısı bunu kullanır). */
function profileMissingOf(vals: ProfileForm | Record<string, unknown>): string[] {
  return PROFILE_REQUIRED.filter((r) => String((vals as Record<string, unknown>)[r.key] ?? "").trim().length < 2).map((r) => r.label);
}

/* İSTEK: işletme profilinde ÇALIŞMA SAATLERİ düzenlenebilir olmalı.
 * Satır 0 = Pazar … 6 = Cumartesi (business_hours.day_of_week ile aynı sıra);
 * saatler DB CHECK'iyle 'HH:MM' biçiminde saklanır — istemcide de aynı doğrulama. */
type HourEdit = { id: string; dayOfWeek: number; opensAt: string; closesAt: string; closed: boolean };
const HOUR_TIME_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const timeOr = (v: string, fallback: string) => (HOUR_TIME_RE.test(v) ? v : fallback);

export type StudioVideo = {
  id: string; topic: string; title: string; durationSec: number;
  scenes: { at: string; visual: string; caption: string; image?: string | null }[];
  captions: Record<string, string[]>; steps: string[]; poster: string | null;
  storagePath: string | null;
  videoUrl?: string | null;
  renderStatus: string; status: string;
};

export default function BusinessDashboard({ data, lang, currency, section, videos = [], range = 14 }: { data: BD; lang: Lang; currency: Currency; section: string; videos?: StudioVideo[]; range?: number }) {
  const t = makeT(lang);
  const toast = useToast();
  const [d, setD] = useState<BD>(data);
  const m = d.metrics;

  async function post(route: string, body: Record<string, unknown>, ok: string, after?: () => void) {
    const res = await fetch(route, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({ ok: false }));
    if (json.ok) { toast.push({ title: ok, tone: "positive" }); after?.(); if (route !== "/api/qr") setTimeout(() => window.location.reload(), 700); }
    else toast.push({ title: json.error ?? "İşlem başarısız", desc: json.errors ? Object.values(json.errors).join(" ") : undefined, tone: "danger" });
    return json;
  }

  /* -------------------------------- OVERVIEW ------------------------------ */
  if (section === "overview") {
    const expiring = d.campaigns.filter((c) => { const l = daysUntil(c.endsAt); return c.status === "PUBLISHED" && l !== null && l >= 0 && l <= 7; });
    const best = [...d.campaigns].sort((a, b) => b.verifiedCount - a.verifiedCount)[0];
    return (
      <div>
        <DashSectionHead eyebrow={t("biz.overview")} title={`${d.biz.name} — genel bakış`}
          desc="Yalnızca sistem tarafından toplanan olaylar gösterilir. Tıklama, QR okutma ve doğrulanmış kullanım ayrı metriklerdir."
          action={<Badge tone="warning">Demo verisi</Badge>} />
        {d.notifications.some((n) => !n.read) ? (
          <Notice tone="info" icon={<Icon.info size={16} />} className="mb-5">
            {d.notifications.filter((n) => !n.read).length} okunmamış büyüme bildirimi var — AI Pazarlama bölümünden inceleyebilirsin.
          </Notice>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Kpi label={t("kpi.impressions")} value={m.impressions} icon={<Icon.eye size={16} />} spark={m.views14} delta={4.2} />
          <Kpi label={t("kpi.clicks")} value={m.clicks} icon={<Icon.cursor size={16} />} spark={m.clicks14} delta={-1.8} />
          <Kpi label={t("kpi.visits")} value={m.pageVisits} icon={<Icon.store size={16} />} />
          <Kpi label={t("kpi.scans")} value={m.qrScans} icon={<Icon.qr size={16} />} hint="QR okutma sayısı" />
          <Kpi label={t("kpi.verified")} value={m.verifiedUsage} icon={<Icon.verified size={16} />} hint="İşletme onayıyla doğrulanan kullanım" />
          <Kpi label={t("kpi.referralTraffic")} value={m.referralTraffic} icon={<Icon.share size={16} />} />
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1.35fr_1fr]">
          <Card>
            <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Son 14 gün · ölçülen olaylar</p>
            <div className="mt-4">
              <AreaLine
                labels={Array.from({ length: 14 }, (_, i) => `${i + 1}`)}
                series={[
                  { name: "Kampanya görüntüleme", data: m.views14, color: "#0b1220" },
                  { name: "Tıklama", data: m.clicks14, color: "#ff4a17" },
                  { name: "QR okutma", data: m.series14, color: "#0e9f6e" },
                ]}
              />
            </div>
          </Card>
          <div className="space-y-5">
            <Card>
              <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">En iyi performans</p>
              {best ? (
                <div className="mt-3">
                  <p className="font-display text-[1.05rem] font-bold text-ink">{best.title}</p>
                  <p className="mt-1 text-[0.82rem] text-muted">{best.verifiedCount} doğrulanmış kullanım · {best.scans} QR okutma</p>
                  <div className="mt-3"><Progress value={best.views ? (best.verifiedCount / best.views) * 100 : 0} /></div>
                  <p className="mt-2 text-[0.76rem] text-muted">Dönüşüm (görüntüleme → doğrulanmış): <strong className="tabular text-ink">{pct(best.views ? best.verifiedCount / best.views : 0, 1)}</strong></p>
                </div>
              ) : <EmptyState title="Henüz kampanya yok" />}
            </Card>
            {expiring.length ? (
              <Notice tone="warning" icon={<Icon.clock size={16} />} title="Süresi yakında doluyor">
                {expiring.map((c) => <p key={c.id}>{c.title} — {daysUntil(c.endsAt)} gün kaldı ({shortDate(c.endsAt!, lang)})</p>)}
              </Notice>
            ) : null}
            <Card>
              <div className="flex items-start justify-between gap-3">
                <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">AI pazarlama ilerlemesi</p>
                <Icon.spark size={16} className="text-accent" />
              </div>
              {(() => {
                const total = d.plan?.days.length ?? 28;
                const done = d.plan?.days.filter((x) => x.done).length ?? 0;
                const drafts = d.contents.filter((c) => c.status === "DRAFT").length;
                const published = d.contents.filter((c) => c.status === "PUBLISHED").length;
                return (
                  <div className="mt-3">
                    <div className="flex items-baseline justify-between text-[0.84rem]">
                      <span className="text-muted">28 günlük program</span>
                      <span className="tabular font-semibold text-ink">{done}/{total} görev</span>
                    </div>
                    <div className="mt-2"><Progress value={total ? (done / total) * 100 : 0} /></div>
                    <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line-soft pt-3 text-center">
                      {[["Üretilen", d.contents.length], ["Onay bekleyen", drafts], ["Yayında", published]].map(([l, v]) => (
                        <div key={String(l)}>
                          <dt className="tabular text-[1.15rem] font-semibold text-ink">{String(v)}</dt>
                          <dd className="mt-0.5 text-[0.68rem] uppercase tracking-[0.08em] text-muted">{String(l)}</dd>
                        </div>
                      ))}
                    </dl>
                    <p className="mt-3 text-[0.76rem] leading-relaxed text-muted">
                      AI içerikleri taslak olarak üretilir; onayınız olmadan yayınlanmaz ve ücretli reklam başlatılmaz.
                    </p>
                  </div>
                );
              })()}
            </Card>

            <Card>
              <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Aktif kampanyalar</p>
              <ul className="mt-3 space-y-2.5">
                {d.campaigns.filter((c) => c.status === "PUBLISHED").slice(0, 4).map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 border-b border-line-soft pb-2.5 last:border-0">
                    <span className="min-w-0 truncate text-[0.85rem] font-medium text-ink">{c.title}</span>
                    <StatusBadge status={c.moderationStatus} lang={lang} />
                  </li>
                ))}
                {d.campaigns.filter((c) => c.status === "PUBLISHED").length === 0 ? (
                  <li className="py-2 text-[0.84rem] text-muted">Yayında kampanya yok.</li>
                ) : null}
              </ul>
            </Card>
          </div>
        </div>
      </div>
    );
  }

  /* --------------------------------- PROFILE ------------------------------ */
  if (section === "profile") return <ProfileSection d={d} onPost={post} lang={lang} />;

  /* -------------------------------- CAMPAIGNS ----------------------------- */
  if (section === "campaigns") {
    // İSTEK (a): eksiksiz profil — kampanya oluşturma/yayınlama kapısı (sunucuda da zorlanır).
    const profileMissing = profileMissingOf(d.biz as unknown as Record<string, unknown>);
    return <CampaignsSection d={d} lang={lang} currency={currency} post={post} profileMissing={profileMissing} />;
  }

  /* ------------------------------------ QR -------------------------------- */
  if (section === "qr") return <QrSection d={d} lang={lang} post={post} />;


  /* --------------------------------- TRAFFIC ------------------------------ */
  if (section === "traffic") {
    const byChannel = [
      { label: "Mağaza içi QR", value: d.usages.filter((u) => u.channel === "IN_STORE").length },
      { label: "Kampanya bağlantısı", value: d.usages.filter((u) => u.channel === "LINK").length },
      { label: "Davet (referral)", value: d.usages.filter((u) => u.channel === "REFERRAL").length },
    ];
    return (
      <div>
        <DashSectionHead eyebrow={t("biz.traffic")} title="Müşteri trafiği" desc="Kanal bazlı yönlendirme; doğrulanmış kullanım ayrı gösterilir." />
        <div className="grid gap-6 lg:grid-cols-2">
          <Card><p className="mb-4 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Kanal dağılımı</p>
            <Donut slices={[{ label: byChannel[0].label, value: byChannel[0].value, color: "#0b1220" }, { label: byChannel[1].label, value: byChannel[1].value, color: "#ff4a17" }, { label: byChannel[2].label, value: byChannel[2].value, color: "#0e9f6e" }]} center={{ value: num(m.qrScans, lang), label: "toplam okutma" }} /></Card>
          <Card><p className="mb-4 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Kampanya bazlı doğrulanmış kullanım</p>
            <HBars rows={d.campaigns.map((c) => ({ label: c.title, value: c.verifiedCount, sub: `${c.scans} QR okutma · ${num(c.clicks, lang)} tıklama` }))} /></Card>
        </div>
        <div className="mt-6"><Card><p className="mb-4 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">14 günlük okutma</p>
          <BarChart data={m.series14} labels={m.series14.map((_, i) => `${i + 1}`)} formatValue={(v) => `${v} okutma`} /></Card></div>
      </div>
    );
  }

  /* -------------------------------- REFERRALS ----------------------------- */
  if (section === "referrals") return (
    <div>
      <DashSectionHead eyebrow={t("biz.referrals")} title="Yönlendirme etkinliği" desc="Davet yoluyla gelen müşteriler ve bu mağazaya bağlı oluşan Damping Bonus hakları." />
      <Notice tone="info" icon={<Icon.info size={16} />} className="mb-5">
        Bonus, müşterinin parası veya DampingVar&apos;ın borcu değildir; yalnızca <strong>bu mağazada</strong> geçerli indirim hakkıdır ve işletme kasasında uygulanır.
      </Notice>
      <div className="grid gap-4 sm:grid-cols-3">
        <Kpi label="Referral kaynaklı okutma" value={d.usages.filter((u) => u.channel === "REFERRAL").length} />
        <Kpi label="Oluşan bonus hakkı" value={d.bonusGrants.length} />
        <Kpi label="Kullanılan bonus" value={d.bonusGrants.filter((b) => b.status === "USED").length} />
      </div>
      <div className="mt-6">
        <Table>
          <thead><tr><Th>Müşteri</Th><Th>Durum</Th><Th>Tutar</Th><Th>Oluşturma</Th></tr></thead>
          <tbody>
            {d.bonusGrants.map((b) => (
              <tr key={b.id}><Td strong>{b.userName}</Td><Td><StatusBadge status={b.status} lang={lang} /></Td>
                <Td right><span className="tabular">{money(b.valueCents, b.currency as Currency, lang)}</span></Td>
                <Td>{b.createdAt ? shortDate(b.createdAt, lang) : "—"}</Td></tr>
            ))}
          </tbody>
        </Table>
      </div>
    </div>
  );

  /* ------------------------------- ADVERTISING ---------------------------- */
  if (section === "advertising") return <AdvertisingSection d={d} lang={lang} post={post} />;
  if (section === "orders") return <OrdersSection d={d} post={post} lang={lang} />;
  if (section === "products") return <ProductsSection d={d} post={post} lang={lang} />;

  /* ------------------------------------ AI -------------------------------- */
  if (section === "ai") return <AiSection d={d} post={post} videos={videos} />;

  /* --------------------------------- GROWTH ------------------------------- */
  if (section === "growth") return <GrowthSection d={d} post={post} lang={lang} />;

  /* --------------------------------- STUDIO ------------------------------- */
  if (section === "studio") return <StudioSection d={d} post={post} videos={videos} lang={lang} />;

  /* -------------------------------- ANALYTICS ----------------------------- */
  if (section === "analytics") return <AnalyticsSection d={d} lang={lang} range={range} />;

  /* ---------------------------------- PLANS ------------------------------- */
  if (section === "plans") return (
    <div>
      <DashSectionHead eyebrow={t("biz.plans")} title="Planlar ve hizmetler" desc="Paket fiyatları yapılandırılabilir; DampingVar hizmet bedelini ayrıca faturalandırır." />
      <Notice tone="info" icon={<Icon.info size={16} />} className="mb-5">Hizmet bedelleri ile müşteriye uygulanan indirimler ayrı alanlardır. DampingVar müşteri ödemesini tahsil etmez.</Notice>
      {d.orderQuota ? <OrderQuotaPanel quota={d.orderQuota} currency={currency} lang={lang} post={post} /> : null}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {d.packages.map((p) => (
          <Card key={p.code} className={p.code === d.biz.planCode ? "border-accent ring-1 ring-accent/25" : ""}>
            <div className="flex items-start justify-between gap-2">
              <p className="font-display text-[1.05rem] font-bold">{p.name}</p>
              {p.code === d.biz.planCode ? <Badge tone="accent">Mevcut</Badge> : null}
            </div>
            <p className="tabular mt-2 text-[1.5rem] font-semibold text-ink">{p.priceMonthlyCents === 0 ? "Ücretsiz" : money(p.priceMonthlyCents, currency, lang)}<span className="text-[0.8rem] font-normal text-muted"> / ay</span></p>
            <ul className="mt-4 space-y-2">{p.features.slice(0, 6).map((f) => <li key={f} className="flex gap-2 text-[0.82rem] text-ink-700"><Icon.check size={14} className="mt-0.5 shrink-0 text-positive" />{f}</li>)}</ul>
            <p className="tabular mt-3 border-t border-line-soft pt-3 text-[0.78rem] leading-relaxed text-muted">
              {p.orderQuotaMonthly == null ? "Sipariş kotası: sınırsız" : `Sipariş kotası: ${num(p.orderQuotaMonthly, lang)} / ay`}
              {p.orderQuotaMonthly != null && p.orderUnitPriceCents != null ? ` · ek sipariş ${money(p.orderUnitPriceCents, currency, lang)} (en az ${num(p.orderTopupMinQty, lang)} ve katları)` : ""}
            </p>
            <Button className="mt-5 w-full" variant={p.code === d.biz.planCode ? "secondary" : "primary"} size="sm" disabled={p.code === d.biz.planCode}
              onClick={() => void post("/api/business", { action: "plan_request", planCode: p.code }, `${p.name} talebin yöneticiye iletildi — onay bekleniyor`)}>
              {p.code === d.biz.planCode ? "Mevcut paketin" : "Paketi seç"}
            </Button>
          </Card>
        ))}
      </div>
      <div className="mt-6"><Card><p className="mb-3 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Sözleşmendeki hizmet bedeli kuralları</p>
        <Table className="border-0"><thead><tr><Th>Hizmet türü</Th><Th>Tür</Th><Th right>Tutar / Oran</Th><Th>Hesaplama</Th><Th>Geçerlilik</Th></tr></thead>
          <tbody>{d.feeRules.map((f) => (<tr key={f.id}><Td strong>{f.serviceType}</Td><Td>{f.kind === "FIXED" ? "Sabit" : "Yüzde"}</Td>
            <Td right><span className="tabular">{f.kind === "FIXED" ? money(f.amountCents, currency, lang) : pct(f.rate, 1)}</span></Td>
            <Td>{f.calculationBase}</Td><Td>{f.validFrom ? shortDate(f.validFrom, lang) : "—"} {f.validTo ? `→ ${shortDate(f.validTo, lang)}` : ""}</Td></tr>))}</tbody></Table></Card></div>
    </div>
  );

  /* -------------------------------- INVOICES ------------------------------ */
  if (section === "invoices") return (
    <div>
      <DashSectionHead eyebrow={t("biz.invoices")} title="Faturalar" desc="DampingVar hizmet bedeli faturaları. Müşteri indirimi veya tahsilatı burada yer almaz." />
      <Notice tone="warning" icon={<Icon.alert size={16} />} className="mb-5">
        Fatura kesimi, muhasebe ve e-fatura entegrasyonu ülke mevzuatına göre ayrıca doğrulanmalıdır. Bu ekrandaki kayıtlar hizmet bedeli durum takibidir.
      </Notice>
      {d.invoices.map((inv) => (
        <Card key={inv.id} className="mb-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="tabular text-[0.74rem] font-semibold uppercase tracking-[0.12em] text-muted">{inv.number}</p>
              <p className="mt-1 font-display text-[1.1rem] font-bold">Dönem: {inv.periodStart ? shortDate(inv.periodStart, lang) : "—"} → {inv.periodEnd ? shortDate(inv.periodEnd, lang) : "—"}</p>
              <p className="mt-1 text-[0.82rem] text-muted">Son ödeme: {inv.dueDate ? shortDate(inv.dueDate, lang) : "—"}{inv.paidAt ? ` · Ödendi: ${shortDate(inv.paidAt, lang)}` : ""}</p>
            </div>
            <div className="text-right">
              <StatusBadge status={inv.status} lang={lang} />
              <p className="tabular mt-2 text-[1.5rem] font-semibold">{money(inv.totalCents, inv.currency as Currency, lang)}</p>
              <p className="tabular text-[0.78rem] text-muted">ara toplam {money(inv.subtotalCents, inv.currency as Currency, lang)} + vergi {money(inv.taxCents, inv.currency as Currency, lang)}</p>
            </div>
          </div>
          <div className="mt-4 border-t border-line-soft pt-3">
            <Table className="border-0"><thead><tr><Th>Hizmet</Th><Th right>Adet</Th><Th right>Birim</Th><Th right>Tutar</Th></tr></thead>
              <tbody>{inv.items.map((it) => (<tr key={it.id}><Td><span className="font-medium">{it.description}</span><span className="ml-2 text-[0.72rem] text-muted">{it.serviceType}{it.appliedRate ? ` · ${pct(it.appliedRate, 1)}` : ""}</span></Td>
                <Td right>{it.quantity}</Td><Td right><span className="tabular">{money(it.unitPriceCents, inv.currency as Currency, lang)}</span></Td>
                <Td right strong><span className="tabular">{money(it.amountCents, inv.currency as Currency, lang)}</span></Td></tr>))}</tbody></Table>
          </div>
          {inv.note ? <p className="mt-3 text-[0.78rem] text-muted">{inv.note}</p> : null}
        </Card>
      ))}
      {d.invoices.length === 0 ? <EmptyState icon={<Icon.receipt size={22} />} title="Fatura kaydı yok" /> : null}
    </div>
  );

  /* -------------------------------- SETTINGS ------------------------------ */
  return (
    <div>
      <DashSectionHead eyebrow={t("biz.settings")} title="Ayarlar" desc="Personel rolleri ve işletme tercihleri." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card padded={false}>
          <p className="border-b border-line px-5 py-3.5 font-display text-[1rem] font-bold">Personel ve roller</p>
          <Table className="border-0 rounded-none"><thead><tr><Th>Ad</Th><Th>E-posta</Th><Th>Rol</Th></tr></thead>
            <tbody>{d.staff.map((s) => (<tr key={s.id}><Td strong>{s.name}</Td><Td>{s.email}</Td><Td><Badge tone={s.role === "OWNER" ? "accent" : s.role === "MANAGER" ? "dark" : "neutral"}>{s.role}</Badge></Td></tr>))}</tbody></Table>
          <div className="border-t border-line px-5 py-4 text-[0.8rem] leading-relaxed text-muted">
            Personel: QR okutabilir, kullanımı doğrulamaya gönderebilir. Yönetici: kampanya oluşturur, içerik onaylar, kullanım doğrular. Sahip: profil, reklam ve fatura görüntüleme dahil tüm yetkiler. Yetkiler sunucuda doğrulanır.
          </div>
        </Card>
        <Card>
          <p className="font-display text-[1rem] font-bold">Görünürlük tercihleri</p>
          <div className="mt-4 space-y-4">
            {[["Arama sonuçlarında göster", true], ["Sponsorlu yerleşimlere dahil ol", d.biz.featured], ["Kampanya bitişinde otomatik hatırlatma", true]].map(([label, val]) => (
              <div key={String(label)} className="flex items-center justify-between gap-4 border-b border-line-soft pb-3 last:border-0">
                <span className="text-[0.86rem] text-ink-700">{String(label)}</span>
                <Toggle checked={Boolean(val)} onChange={(v) => toast.push({ title: v ? "Etkinleştirildi" : "Devre dışı", desc: String(label), tone: "neutral" })} label={String(label)} />
              </div>
            ))}
          </div>
          <Notice tone="neutral" className="mt-5" icon={<Icon.lock size={16} />}>
            Ücretli yerleşimler “Sponsorlu” etiketiyle gösterilir. AI veya sistem, sen onaylamadan ücretli reklam başlatmaz.
          </Notice>
        </Card>
      </div>
      {/* FAZ 12C — sipariş modları (gel-al/rezerve/paket servis), sipariş alım
       * anahtarı, otomatik fiş yazdırma ve KDV oranı. */}
      <div className="mt-6"><OrderSettingsCard d={d} post={post} /></div>
    </div>
  );
}


/* ------------------------------ alt bölümler ------------------------------ */

function ProfileSection({ d, onPost, lang }: { d: BD; onPost: (r: string, b: Record<string, unknown>, m: string) => Promise<unknown>; lang: Lang }) {
  const [f, setF] = useState<ProfileForm>({
    name: d.biz.name, description: d.biz.description ?? "", story: d.biz.story ?? "", phone: d.biz.phone ?? "",
    whatsapp: d.biz.whatsapp ?? "", instagram: d.biz.instagram ?? "", website: d.biz.website ?? "", address: d.biz.address,
    subCategory: d.biz.subCategory ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  // Konum: adres alanından sonra (tarayıcı konum izni açıksa) otomatik alınır; "Kaydet" ile kaydedilir.
  // Sunucu kayıtlı adresi ayrıca koordinata çevirir; çevrilemezse bu tarayıcı konumu kullanılır.
  const [browserPos, setBrowserPos] = useState<{ lat: number; lng: number } | null>(null);
  const [posState, setPosState] = useState<"idle" | "loading" | "ok" | "denied">("idle");
  function fetchBrowserPos(force: boolean) {
    if (typeof navigator === "undefined" || !navigator.geolocation) { setPosState("denied"); return; }
    const go = () => {
      setPosState("loading");
      navigator.geolocation.getCurrentPosition(
        (p) => { setBrowserPos({ lat: p.coords.latitude, lng: p.coords.longitude }); setPosState("ok"); },
        () => setPosState("denied"),
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
      );
    };
    if (force) { go(); return; }
    (navigator.permissions?.query({ name: "geolocation" as PermissionName }) ?? Promise.reject())
      .then((r) => { if (r.state === "granted") go(); })
      .catch(() => undefined);
  }
  const savedLoc = d.biz.lat != null && d.biz.lng != null;
  // İSTEK (a): eksiksiz profil — canlı ölçer (tüm alanlar) + zorunlu alan doğrulaması.
  const missingNow = profileMissingOf(f);
  const filledAll = [...PROFILE_REQUIRED, ...PROFILE_OPTIONAL].filter((r) => String(f[r.key] ?? "").trim().length >= 2).length;
  const pctComplete = Math.round((filledAll / (PROFILE_REQUIRED.length + PROFILE_OPTIONAL.length)) * 100);

  /* ---------- FAZ 12D — kapak (banner) + "İşletmeden kareler" galeri yüklemesi ---------- */
  const [mediaBusy, setMediaBusy] = useState<string | null>(null);
  const [galleryCaption, setGalleryCaption] = useState("");

  /* ---------- Çalışma saatleri (düzenlenebilir) ----------
   * 7 günün tamamı her zaman listede durur; kayıt edilmemiş gün DB'de yoksa
   * sunucu günü insert eder, varsa günceller (bkz. supabase-actions "hours"). */
  const [hours, setHours] = useState<HourEdit[]>(() =>
    Array.from({ length: 7 }, (_, day) => {
      const h = d.hours.find((x) => x.dayOfWeek === day);
      return { id: h?.id ?? "", dayOfWeek: day, opensAt: h?.opensAt || "09:00", closesAt: h?.closesAt || "22:00", closed: !!h?.closed };
    }),
  );
  const [hoursBusy, setHoursBusy] = useState(false);
  const today = zonedClock(new Date(), businessZone()).day; // 0 = Pazar … 6 = Cumartesi (business_hours.day_of_week ile aynı)

  function patchHour(day: number, patch: Partial<HourEdit>) {
    setHours((prev) => prev.map((h) => (h.dayOfWeek === day ? { ...h, ...patch } : h)));
  }

  async function saveHours() {
    const payload = hours.map((h) => ({
      id: h.id || undefined,
      dayOfWeek: h.dayOfWeek,
      opensAt: timeOr(h.opensAt, "09:00"),
      closesAt: timeOr(h.closesAt, "22:00"),
      closed: h.closed,
    }));
    setHoursBusy(true);
    try {
      await onPost("/api/business", { action: "hours", hours: payload }, "Çalışma saatleri güncellendi");
    } finally {
      setHoursBusy(false);
    }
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

  /** Dosyayı PUBLIC business-media bucket'ına yükler (yol her zaman işletme klasöründe). */
  async function uploadToBusinessMedia(file: File, name: string): Promise<{ path: string; url: string } | null> {
    const sb = getBrowserSupabase();
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${d.biz.id}/${name}-${crypto.randomUUID()}.${ext}`;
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
    setMediaBusy("cover-up");
    try {
      const up = await uploadToBusinessMedia(file, "cover");
      if (up) await onPost("/api/business", { action: "cover", storagePath: up.path, url: up.url }, "Kapak görseli güncellendi");
    } finally {
      setMediaBusy(null);
    }
  }

  async function clearCover() {
    setMediaBusy("cover-clear");
    try {
      await onPost("/api/business", { action: "cover", storagePath: "", url: "" }, "Kapak görseli kaldırıldı");
    } finally {
      setMediaBusy(null);
    }
  }

  async function addGallery(file: File) {
    if (!checkImage(file)) return;
    setMediaBusy("gallery-add");
    try {
      const up = await uploadToBusinessMedia(file, "kare");
      if (up) {
        await onPost("/api/business", { action: "media_add", storagePath: up.path, url: up.url, caption: galleryCaption }, "Kare galeriye eklendi");
        setGalleryCaption("");
      }
    } finally {
      setMediaBusy(null);
    }
  }

  async function deleteGallery(id: string) {
    setMediaBusy(`gallery-${id}`);
    try {
      await onPost("/api/business", { action: "media_delete", id }, "Kare silindi");
    } finally {
      setMediaBusy(null);
    }
  }

  return (
    <div>
      <DashSectionHead eyebrow={t2(lang)} title="İşletme profili" desc="Bu bilgiler kamuya açık işletme sayfanda, aramada ve AI içerik üretiminde kullanılır." />
      <Card>
        <div className="mb-5 rounded-[4px] border border-line bg-canvas px-4 py-3">
          <div className="flex items-center justify-between text-[0.84rem]">
            <span className="font-semibold text-ink">Profil tamamlama</span>
            <span className="tabular font-bold text-accent-700">%{pctComplete}</span>
          </div>
          <div className="mt-2"><Progress value={pctComplete} /></div>
          {missingNow.length ? (
            <p className="mt-2 text-[0.78rem] leading-relaxed text-warning">
              Eksik zorunlu alanlar: {missingNow.join(", ")}. Kampanya oluşturmak ve yayınlamak için profilinin eksiksiz olması gerekir.
            </p>
          ) : (
            <p className="mt-2 text-[0.78rem] text-muted">Tüm zorunlu alanlar dolu. İsteğe bağlı alanları doldurmak profilini öne çıkarır.</p>
          )}
        </div>
        <form className="grid gap-4 md:grid-cols-2" onSubmit={async (e) => {
          e.preventDefault();
          const errs: Record<string, string> = {};
          for (const r of PROFILE_REQUIRED) if (String(f[r.key] ?? "").trim().length < 2) errs[r.key] = `${r.label} zorunludur.`;
          if (Object.keys(errs).length) {
            setErrors(errs);
            toast.push({ title: "Profil eksiksiz", desc: `Zorunlu alanları doldur: ${Object.keys(errs).map((k) => PROFILE_REQUIRED.find((r) => r.key === k)?.label).join(", ")}.`, tone: "danger" });
            return;
          }
          setErrors({});
          setBusy(true);
          await onPost("/api/business", { action: "profile", ...f, prevAddress: d.biz.address, browserLat: browserPos?.lat, browserLng: browserPos?.lng }, "Profil güncellendi — konum adresten güncellendi");
          setBusy(false);
        }}>
          <Field label="İşletme adı" required error={errors.name}><Input value={f.name} invalid={!!errors.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Alt kategori" required error={errors.subCategory} hint="Örn. Ev yemekleri, Kahve, Kuaför"><Input value={f.subCategory} invalid={!!errors.subCategory} onChange={(e) => setF({ ...f, subCategory: e.target.value })} /></Field>
          <Field label="Telefon" required error={errors.phone}><Input value={f.phone} invalid={!!errors.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="WhatsApp"><Input value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} /></Field>
          <Field label="Instagram"><Input value={f.instagram} onChange={(e) => setF({ ...f, instagram: e.target.value })} /></Field>
          <Field label="Web sitesi"><Input value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} /></Field>
          <Field label="Adres" required error={errors.address} className="md:col-span-2"><Input value={f.address} invalid={!!errors.address} onChange={(e) => setF({ ...f, address: e.target.value })} onBlur={() => fetchBrowserPos(false)} /></Field>
          <div className="md:col-span-2 -mt-2 rounded-[4px] border border-line bg-canvas px-3 py-2 text-[0.8rem] text-muted">
            <p>
              <strong className="text-ink">Konum:</strong>{" "}
              {savedLoc ? <span className="tabular">{d.biz.lat?.toFixed(5)}, {d.biz.lng?.toFixed(5)} (kayıtlı)</span> : "henüz kayıtlı değil"}
              {posState === "ok" && browserPos ? <span className="tabular"> · tarayıcı konumu alındı: {browserPos.lat.toFixed(5)}, {browserPos.lng.toFixed(5)}</span> : null}
              {posState === "loading" ? " · konum alınıyor…" : null}
              {posState === "denied" ? " · tarayıcı konumu alınamadı (izin kapalı)" : null}
            </p>
            <p className="mt-1">Kaydet’e bastığında adresin konuma çevrilir ve işletme konumu otomatik güncellenir; müşteriler “yakınımdaki işletmeler” listesinde seni mesafeye göre görür. Adres çevrilemezse tarayıcı konumu kullanılır.</p>
            <button type="button" className="mt-1 font-medium text-accent hover:underline" onClick={() => fetchBrowserPos(true)}>Şu anki konumumu al</button>
          </div>
          <Field label="Kısa açıklama" required error={errors.description} className="md:col-span-2" hint="AI içerikleri bu açıklamaya ve ürün/hizmet bilgilerine göre uyarlanır."><Textarea rows={3} value={f.description} invalid={!!errors.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <Field label="İşletme hikâyesi" className="md:col-span-2"><Textarea rows={3} value={f.story} onChange={(e) => setF({ ...f, story: e.target.value })} /></Field>
          <div className="md:col-span-2"><Button type="submit" loading={busy}>Değişiklikleri kaydet</Button></div>
        </form>
      </Card>

      {/* FAZ 12D — kapak (banner): public işletme sayfasının üst bandı */}
      <div className="mt-6">
        <Card>
          <p className="mb-1 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Kapak görseli (banner)</p>
          <p className="mb-3 text-[0.82rem] leading-relaxed text-muted">
            Kamuya açık işletme sayfanın üst bandında görünür. JPG, PNG veya WebP — en fazla 5MB.
          </p>
          <div className="flex flex-wrap items-start gap-4">
            <div className="h-24 w-40 shrink-0 overflow-hidden rounded-[4px] border border-line bg-canvas">
              {d.biz.coverImage ? (
                <img src={d.biz.coverImage} alt="Kapak görseli" className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full items-center justify-center text-[0.72rem] text-muted">Kapak yok</span>
              )}
            </div>
            <div className="flex flex-col items-start gap-2">
              <label className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[4px] border-2 border-dashed px-3 text-[0.8rem] font-medium ${mediaBusy ? "cursor-wait border-line text-muted" : "cursor-pointer border-line text-ink-700 hover:border-accent hover:text-accent"}`}>
                <Icon.upload size={14} />
                {mediaBusy === "cover-up" ? "Yükleniyor…" : "Kapak yükle"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={!!mediaBusy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void uploadCover(file);
                  }}
                />
              </label>
              {d.biz.coverImage ? (
                <Button size="sm" variant="secondary" loading={mediaBusy === "cover-clear"} onClick={() => void clearCover()}>Kapağı kaldır</Button>
              ) : null}
            </div>
          </div>
        </Card>
      </div>

      {/* FAZ 12D — "İşletmeden kareler" galerisi */}
      <div className="mt-6">
        <Card>
          <p className="mb-1 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">İşletmeden kareler (galeri)</p>
          <p className="mb-3 text-[0.82rem] leading-relaxed text-muted">
            Yüklediğin görseller kamuya açık sayfanda &quot;Galeri&quot; bölümünde sergilenir. Her biri en fazla 5MB; işletme başına en fazla 24 kare.
          </p>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <Field label="Altyazı (isteğe bağlı)">
              <Input value={galleryCaption} maxLength={120} placeholder="Örn. Hafta sonu menüsü" onChange={(e) => setGalleryCaption(e.target.value)} />
            </Field>
            <label className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[4px] border-2 border-dashed px-3 text-[0.8rem] font-medium ${mediaBusy === "gallery-add" ? "cursor-wait border-line text-muted" : "cursor-pointer border-line text-ink-700 hover:border-accent hover:text-accent"}`}>
              <Icon.upload size={14} />
              {mediaBusy === "gallery-add" ? "Yükleniyor…" : "Kare yükle"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={!!mediaBusy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void addGallery(file);
                }}
              />
            </label>
          </div>
          {d.media.length ? (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {d.media.map((mm) => (
                <figure key={mm.id} className="relative overflow-hidden rounded-[4px] border border-line">
                  <div className="aspect-[4/3] bg-canvas">
                    {mm.url ? <img src={mm.url} alt={mm.caption ?? ""} loading="lazy" className="h-full w-full object-cover" /> : null}
                  </div>
                  {mm.caption ? <figcaption className="truncate px-2 py-1 text-[0.7rem] text-muted">{mm.caption}</figcaption> : null}
                  <button
                    type="button"
                    aria-label="Kareyi sil"
                    disabled={mediaBusy !== null}
                    className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-[3px] border border-line bg-surface/90 text-[0.85rem] leading-none text-danger hover:border-danger disabled:opacity-50"
                    onClick={() => void deleteGallery(mm.id)}
                  >
                    ✕
                  </button>
                </figure>
              ))}
            </div>
          ) : (
            <p className="text-[0.82rem] text-muted">Henüz kare yüklenmedi.</p>
          )}
        </Card>
      </div>

      {/* Çalışma saatleri — panelde düzenlenebilir (kamuya açık sayfada da yayınlanır) */}
      <div className="mt-6">
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Çalışma saatleri</p>
              <p className="mt-1.5 max-w-[72ch] text-[0.82rem] leading-relaxed text-muted">
                Her gün için açılış ve kapanış saatini düzenleyebilirsin. &quot;Kapalı&quot; işaretlenen gün kamuya açık
                işletme sayfanda &quot;Kapalı&quot; olarak görünür; o günün saatleri yine de saklanır.
              </p>
            </div>
            <Button size="sm" loading={hoursBusy} icon={<Icon.check size={14} />} onClick={() => void saveHours()}>
              Çalışma saatlerini kaydet
            </Button>
          </div>

          <ul className="mt-4 space-y-2.5">
            {hours.map((h) => (
              <li key={h.dayOfWeek} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line-soft pb-2.5 last:border-0 last:pb-0">
                <span className={`w-[104px] shrink-0 text-[0.85rem] leading-tight ${h.dayOfWeek === today ? "font-bold text-accent" : "font-medium text-ink-700"}`}>
                  {DAY_NAMES.tr[h.dayOfWeek]}
                  {h.dayOfWeek === today ? <span className="block text-[0.6rem] font-semibold uppercase tracking-[0.12em] text-muted">bugün</span> : null}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="text-[0.74rem] text-muted">Açılış</span>
                  <Input
                    type="time"
                    className="tabular w-[6.75rem] px-2 text-[0.85rem]"
                    value={h.opensAt}
                    disabled={h.closed}
                    aria-label={`${DAY_NAMES.tr[h.dayOfWeek]} açılış saati`}
                    onChange={(e) => patchHour(h.dayOfWeek, { opensAt: e.target.value })}
                  />
                </span>
                <span className="text-muted">–</span>
                <span className="flex items-center gap-1.5">
                  <span className="text-[0.74rem] text-muted">Kapanış</span>
                  <Input
                    type="time"
                    className="tabular w-[6.75rem] px-2 text-[0.85rem]"
                    value={h.closesAt}
                    disabled={h.closed}
                    aria-label={`${DAY_NAMES.tr[h.dayOfWeek]} kapanış saati`}
                    onChange={(e) => patchHour(h.dayOfWeek, { closesAt: e.target.value })}
                  />
                </span>
                <span className="ml-auto flex items-center gap-3">
                  <span className="tabular text-[0.78rem] font-medium text-muted">{h.closed ? "Kapalı" : "Açık"}</span>
                  <Checkbox checked={h.closed} label="Kapalı" onChange={(v) => patchHour(h.dayOfWeek, { closed: v })} />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
const t2 = (lang: Lang) => makeT(lang)("biz.profile");

function CampaignsSection({ d, lang, currency, post, profileMissing }: { d: BD; lang: Lang; currency: Currency; post: (r: string, b: Record<string, unknown>, m: string) => Promise<unknown>; profileMissing: string[] }) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState(false);
  const [confirm, setConfirm] = useState<null | { id: string; status: string; title: string }>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [f, setF] = useState({ ...EMPTY });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("ALL");
  const [tplKey, setTplKey] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const t = makeT(lang);
  const toast = useToast();
  const [imgUploading, setImgUploading] = useState(false);

  function openNew() {
    // İSTEK (a): eksiksiz işletme profili olmadan yeni kampanya açılmaz (sunucuda da zorlanır).
    if (profileMissing.length) {
      toast.push({
        title: "İşletme profili eksiksiz",
        desc: `Eksik zorunlu alanlar: ${profileMissing.join(", ")}. Yeni kampanya oluşturmak için İşletme Profili'ni tamamla.`,
        tone: "danger",
      });
      return;
    }
    setEditing(null); setF({ ...EMPTY, currency: d.biz.currency ?? currency }); setErrors({}); setPreview(false); setTplKey(""); setOpen(true);
  }
  function openEdit(id: string) {
    const c = d.campaigns.find((x) => x.id === id); if (!c) return;
    setEditing(id);
    // Not: para alanları formda BİRİM tutar olarak tutulur; kaydetmede ×100'e çevrilir.
    setF({ ...EMPTY, title: c.title, description: c.description ?? "", terms: c.terms ?? "", type: c.type, discountPercent: c.discountPercent, discountAmountCents: c.discountAmountCents / 100, minBasketCents: c.minBasketCents / 100, currency: c.currency, startsAt: (c.startsAt ?? "").slice(0, 10), endsAt: (c.endsAt ?? "").slice(0, 10), timeStart: c.timeStart ?? "", timeEnd: c.timeEnd ?? "", eligibleItems: c.eligibleItems.join(", "), exclusions: c.exclusions.join(", "), imageUrl: c.imageUrl ?? "", perCustomerLimit: c.perCustomerLimit, usageLimit: c.usageLimit ?? 500, qrEnabled: c.qrEnabled, serviceModes: c.serviceModes?.length ? c.serviceModes : ["GEL_AL", "REZERVE", "PAKET_SERVIS"], paymentScope: c.paymentScope?.length ? c.paymentScope : ["CASH_DOOR", "CARD_DOOR"] });
    setErrors({}); setPreview(false); setTplKey(""); setOpen(true);
  }

  /** İSTEK (b): hazır taslak örneği seçimi formu doldurur (yayın hâlâ işletme onaylı). */
  function applyTpl(tpl: CampaignTemplate) {
    setTplKey(tpl.key);
    setF((prev) => ({ ...prev, ...applyCampaignTemplate(tpl) }));
    setErrors({});
  }

  /** İSTEK (c): AI, işletme profili + ürün/hizmetlere göre uyarlanmış taslağı forma aktarır (POST /api/ai — yine taslak). */
  async function aiAdapt() {
    setAiBusy(true);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "campaign",
          goal: tplKey ? `Hazır taslağı işletmeime uyarla: ${CAMPAIGN_TEMPLATES.find((x) => x.key === tplKey)?.label ?? "genel kampanya"}` : "Yeni kampanya taslağı hazırla",
        }),
      });
      const json = await res.json().catch(() => ({ ok: false }) as Record<string, unknown>);
      if (json.ok && json.fields) {
        setF((prev) => ({ ...prev, ...(json.fields as Partial<typeof EMPTY>) }));
        setErrors({});
        toast.push({ title: "AI taslağı forma aktarıldı", desc: "İşletme adın, ilçen, kategorin, ürün ve hizmetlerine göre uyarlandı; yayın öncesi gözden geçir.", tone: "positive" });
      } else {
        toast.push({ title: String(json.error ?? "AI üretimi başarısız"), tone: "danger" });
      }
    } catch {
      toast.push({ title: "Ağ hatası oluştu", desc: "AI çağrısı tamamlanamadı; tekrar dene.", tone: "danger" });
    }
    setAiBusy(false);
  }

  // AI Büyüme Asistanı — kabul edilmiş öneri sonrası forma otomatik aktarım (mevcut form kullanılır).
  useEffect(() => {
    const raw = sessionStorage.getItem("dv:growth:campaign");
    if (!raw) return;
    sessionStorage.removeItem("dv:growth:campaign");
    try {
      const parsed = JSON.parse(raw) as { fields?: Record<string, string | number> };
      if (!parsed.fields) return;
      if (profileMissing.length) {
        toast.push({ title: "İşletme profili eksiksiz", desc: "AI taslağını uygulamak için önce İşletme Profili'ni tamamla.", tone: "danger" });
        return;
      }
      setEditing(null);
      setF((prev) => ({ ...prev, ...(parsed.fields as Partial<typeof EMPTY>) }));
      setErrors({});
      setPreview(false);
      setTplKey("");
      setOpen(true);
      toast.push({ title: "AI taslağı forma aktarıldı", desc: "Gözden geçir; görsel eklemeden yayınlanamaz.", tone: "positive" });
    } catch {
      // bozuk veri — yoksay
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Kampanya görselini tarayıcıdan doğrudan Supabase Storage'a yükler (FAZ 11). */
  async function uploadCampaignImage(file: File) {
    const MAX = 5 * 1024 * 1024;
    const okTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!okTypes.includes(file.type)) {
      toast.push({ title: "Geçersiz dosya türü", desc: "Yalnızca JPG, PNG veya WebP yüklenebilir.", tone: "danger" });
      return;
    }
    if (file.size > MAX) {
      toast.push({ title: "Dosya çok büyük", desc: "Görsel en fazla 5MB olabilir.", tone: "danger" });
      return;
    }
    setImgUploading(true);
    try {
      const sb = getBrowserSupabase();
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = `${d.biz.id}/${crypto.randomUUID()}.${ext}`;
      const { data, error } = await sb.storage.from("campaign-media").upload(path, file, { contentType: file.type, upsert: false });
      if (error) {
        toast.push({ title: "Yükleme başarısız", desc: error.message, tone: "danger" });
        return;
      }
      const { data: pub } = sb.storage.from("campaign-media").getPublicUrl(data.path);
      setF((prev) => ({ ...prev, imageUrl: pub.publicUrl }));
      toast.push({ title: "Görsel yüklendi", desc: "Kampanya görseli forma eklendi.", tone: "positive" });
    } catch {
      toast.push({ title: "Yükleme başarısız", desc: "Ağ hatası oluştu; tekrar dene.", tone: "danger" });
    } finally {
      setImgUploading(false);
    }
  }

  function validate(publish: boolean) {
    const e: Record<string, string> = {};
    if (f.title.trim().length < 5) e.title = "Başlık en az 5 karakter olmalı.";
    if (f.description.trim().length < 10) e.description = "Açıklama en az 10 karakter olmalı.";
    if (f.terms.trim().length < 20) e.terms = "Koşullar en az 20 karakter olmalı; müşteriye gösterilir.";
    if (f.type === "PERCENT" && (f.discountPercent <= 0 || f.discountPercent > 70)) e.discountPercent = "%1–70 aralığında olmalı.";
    if ((f.type === "FIXED" || f.type === "PRODUCT") && f.discountAmountCents <= 0) e.discountAmountCents = "Sabit indirim 0'dan büyük olmalı.";
    if (f.endsAt && f.startsAt && new Date(f.endsAt) <= new Date(f.startsAt)) e.endsAt = "Bitiş, başlangıçtan sonra olmalı.";
    // FAZ 12C-3 — kapsam zorunlu: en az bir sipariş tipi + en az bir ödeme yöntemi (sunucuda da zorlanır).
    if (!Array.isArray(f.serviceModes) || !f.serviceModes.length) e.serviceModes = "Kapsam seç: gel-al, rezerve ve/veya paket servis (en az biri).";
    if (!Array.isArray(f.paymentScope) || !f.paymentScope.length) e.paymentScope = "Ödeme kapsamı seç: nakit ve/veya kart (en az biri).";
    // İSTEK (d): görsel olmadan yayınlama YOK (sunucuda da zorlanır).
    if (publish && !f.imageUrl.trim()) e.imageUrl = "Yayınlamak için kampanya görseli gerekli. Görsel yükle veya bağlantısını gir.";
    setErrors(e); return Object.keys(e).length === 0;
  }

  async function save(publish: boolean) {
    if (!validate(publish)) return;
    setBusy(true);
    await post("/api/campaigns", {
      action: "upsert", id: editing ?? undefined, publish, ...f,
      discountAmountCents: Math.round(f.discountAmountCents * 100), minBasketCents: Math.round(f.minBasketCents * 100),
      eligibleItems: f.eligibleItems.split(",").map((s) => s.trim()).filter(Boolean),
      exclusions: f.exclusions.split(",").map((s) => s.trim()).filter(Boolean),
      startsAt: f.startsAt || undefined, endsAt: f.endsAt || undefined,
    }, publish ? "Kampanya yayınlandı (moderasyon onayı bekliyor)" : "Taslak kaydedildi");
    setBusy(false); setOpen(false);
  }

  return (
    <div>
      <DashSectionHead eyebrow={t("biz.campaigns")} title="Kampanya yöneticisi"
        desc="Taslak / yayında / duraklatıldı / süresi doldu. Koşullar geçmiş kayıtları geriye dönük değiştirmez."
        action={<Button icon={<Icon.plus size={15} />} onClick={openNew}>Yeni kampanya</Button>} />

      {profileMissing.length ? (
        <Notice tone="warning" icon={<Icon.alert size={16} />} title="İşletme profili eksiksiz" className="mb-5">
          Eksik zorunlu alanlar: {profileMissing.join(", ")} — yeni kampanya oluşturmak ve yayınlamak için İşletme Profili bölümünü tamamla.
        </Notice>
      ) : null}

      <div className="mb-5">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { key: "ALL", label: "Tümü", count: d.campaigns.length },
            { key: "PUBLISHED", label: "Yayında", count: d.campaigns.filter((c) => c.status === "PUBLISHED").length },
            { key: "DRAFT", label: "Taslak", count: d.campaigns.filter((c) => c.status === "DRAFT").length },
            { key: "PAUSED", label: "Duraklatıldı", count: d.campaigns.filter((c) => c.status === "PAUSED").length },
            { key: "EXPIRED", label: "Süresi doldu", count: d.campaigns.filter((c) => (daysUntil(c.endsAt) ?? 1) < 0).length },
          ]}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {d.campaigns
          .filter((c) =>
            tab === "ALL" ? true : tab === "EXPIRED" ? (daysUntil(c.endsAt) ?? 1) < 0 : c.status === tab
          )
          .map((c) => {
          const left = daysUntil(c.endsAt);
          return (
            <Card key={c.id} className="hover-lift">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="tabular text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-muted">{c.code}</p>
                  <p className="mt-1 font-display text-[1.05rem] font-bold leading-snug">{c.title}</p>
                </div>
                <span className="tabular shrink-0 rounded-[3px] bg-accent-soft px-2.5 py-1.5 text-[0.95rem] font-bold text-accent-700">
                  {c.discountPercent > 0 ? `%${c.discountPercent}` : money(c.discountAmountCents, c.currency as Currency, lang)}
                </span>
              </div>
              <p className="mt-2 line-clamp-2 text-[0.84rem] leading-relaxed text-muted">{c.description}</p>
              <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-line-soft pt-3 text-[0.78rem]">
                <div><dt className="text-muted">{t("common.minBasket")}</dt><dd className="tabular font-semibold">{c.minBasketCents ? money(c.minBasketCents, c.currency as Currency, lang) : "—"}</dd></div>
                <div><dt className="text-muted">{t("common.validUntil")}</dt><dd className="tabular font-semibold">{c.endsAt ? shortDate(c.endsAt, lang) : "—"}{left !== null && left >= 0 && left <= 7 ? <span className="text-warning"> · {left} gün</span> : null}</dd></div>
              </dl>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <StatusBadge status={c.status} lang={lang} /><StatusBadge status={c.moderationStatus} lang={lang} />
                {/* FAZ 12C-3 — kapsam rozetleri: çoklu sipariş tipi + ödeme kapsamı. */}
                {!c.serviceModes || c.serviceModes.length === 3 ? (
                  <Badge tone="neutral">Tüm sipariş tipleri</Badge>
                ) : c.serviceModes.map((m) => (
                  <Badge key={m} tone="positive">{m === "GEL_AL" ? "Gel-al" : m === "REZERVE" ? "Rezerve" : "Paket servis"}</Badge>
                ))}
                {c.paymentScope?.length === 1 ? <Badge tone="accent">{c.paymentScope[0] === "CASH_DOOR" ? "Nakite özel" : "Karta özel"}</Badge> : null}
                {c.isSponsored ? <Badge tone="accent">{t("common.sponsored")}</Badge> : null}
                <span className="tabular ml-auto text-[0.74rem] text-muted">{num(c.views, lang)} gösterim · {num(c.clicks, lang)} tıklama · {c.verifiedCount} doğrulandı</span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" icon={<Icon.edit size={14} />} onClick={() => openEdit(c.id)}>{t("common.edit")}</Button>
                <Button size="sm" variant="ghost" href={`/kampanya/${c.slug ?? c.code}`}>Önizle</Button>
                {c.status === "PUBLISHED"
                  ? <Button size="sm" variant="danger" onClick={() => setConfirm({ id: c.id, status: "PAUSED", title: c.title })}>{t("common.pause")}</Button>
                  : <Button size="sm" onClick={() => {
                    // İSTEK (d): kart üzerinden yayınlama da görselsiz engellenir (sunucuda da zorlanır).
                    if (!c.imageUrl) { toast.push({ title: "Görsel olmadan yayınlanamaz", desc: "Önce Düzenle ile kampanyaya görsel ekle.", tone: "danger" }); return; }
                    setConfirm({ id: c.id, status: "PUBLISHED", title: c.title });
                  }}>{t("common.publish")}</Button>}
              </div>
            </Card>
          );
        })}
      </div>

      <Dialog open={open} onClose={() => setOpen(false)} width="max-w-3xl" title={editing ? "Kampanyayı düzenle" : "Yeni kampanya"}
        desc="İndirim türü, minimum sepet, tarihler, uygun ürünler ve istisnalar. Yayın öncesi önizleme kullan."
        footer={<>
          <Button variant="ghost" onClick={() => setPreview((p) => !p)} icon={<Icon.eye size={15} />}>{preview ? "Formu göster" : t("common.preview")}</Button>
          <Button variant="secondary" onClick={() => setOpen(false)}>{t("common.cancel")}</Button>
          <Button variant="dark" loading={busy} onClick={() => void save(false)}>Taslak kaydet</Button>
          <Button loading={busy} onClick={() => void save(true)} icon={<Icon.check size={15} />}>{t("common.publish")}</Button>
        </>}>
        {!editing ? (
          <div className="mb-4 rounded-[4px] border border-line bg-canvas px-4 py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Hazır taslak örnekleri</p>
                <p className="mt-1 text-[0.78rem] leading-relaxed text-muted">Bir örnek seç, form doldurulsun; AI ile işletme adını, ilçeni, kategorini ve ürün/hizmetlerini içerecek şekilde uyarlayabilirsin.</p>
              </div>
              <Button size="sm" variant="secondary" icon={<Icon.spark size={14} />} loading={aiBusy} onClick={() => void aiAdapt()}>AI ile işletme profiline göre uyarla</Button>
            </div>
            <div className="mt-3">
              <Select value={tplKey} onChange={(e) => { const tpl = CAMPAIGN_TEMPLATES.find((x) => x.key === e.target.value); if (tpl) applyTpl(tpl); }}>
                <option value="">Taslak seç…</option>
                {CAMPAIGN_TEMPLATES.map((tpl) => (<option key={tpl.key} value={tpl.key}>{tpl.label}</option>))}
              </Select>
            </div>
            {tplKey ? <p className="mt-2 text-[0.78rem] text-muted">{CAMPAIGN_TEMPLATES.find((x) => x.key === tplKey)?.hint}</p> : null}
            <p className="mt-2 text-[0.74rem] text-muted">Taslaklar örnek metinlerle gelir; yayınlamadan önce gözden geçir. Görsel eklemeden kampanya yayınlanamaz.</p>
          </div>
        ) : null}
        {preview ? (
          <Card className="border-accent/30 bg-accent-soft/30">
            <p className="text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-accent-700">Müşterinin göreceği önizleme</p>
            <p className="mt-2 font-display text-[1.25rem] font-bold">{f.title || "Kampanya başlığı"}</p>
            <p className="mt-1 text-[0.9rem] text-ink-700">{f.description || "Açıklama burada görünecek."}</p>
            <div className="mt-3 flex flex-wrap gap-2 text-[0.8rem]">
              <Badge tone="accent">{f.type === "PERCENT" ? `%${f.discountPercent} indirim` : `${f.discountAmountCents} ${f.currency} indirim`}</Badge>
              <Badge tone="neutral">Min. sepet {f.minBasketCents || 0} {f.currency}</Badge>
              {f.endsAt ? <Badge tone="neutral">{shortDate(f.endsAt, lang)} tarihine kadar</Badge> : null}
            </div>
            <p className="mt-3 whitespace-pre-line text-[0.82rem] leading-relaxed text-muted">{f.terms || "Koşullar…"}</p>
            <p className="mt-3 text-[0.76rem] text-muted">İndirim, koşullar sağlandığında işletme tarafından kasada uygulanır.</p>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Kampanya başlığı" required error={errors.title} className="sm:col-span-2"><Input value={f.title} invalid={!!errors.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Hafta içi akşam %20 indirim" /></Field>
            <Field label="Açıklama" required error={errors.description} className="sm:col-span-2"><Textarea rows={2} value={f.description} invalid={!!errors.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
            <Field label="Koşullar (müşteriye gösterilir)" required error={errors.terms} hint="Saat aralığı, minimum sepet, istisnalar, birleştirilebilirlik." className="sm:col-span-2"><Textarea rows={3} value={f.terms} invalid={!!errors.terms} onChange={(e) => setF({ ...f, terms: e.target.value })} /></Field>
            <Field label="İndirim türü"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
              {["PERCENT", "FIXED", "PRODUCT", "HOUR", "DAY", "FIRST", "RETURN", "QR_ONLY"].map((v) => <option key={v} value={v}>{v}</option>)}
            </Select></Field>
            {/* FAZ 12C-3 — kapsam artık ÇOKLU: gel-al / rezerve / paket servis ayrı ayrı işaretlenir. */}
            <Field label="Hangi sipariş tiplerinde geçerli?" required error={errors.serviceModes} hint="Birkaçını işaretleyebilirsin; hepsi işaretliyse tüm sipariş tiplerinde geçerlidir." className="sm:col-span-2">
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {([["GEL_AL", "Gel-al (işletme içi)"], ["REZERVE", "Rezerve"], ["PAKET_SERVIS", "Paket servis (adrese teslim)"]] as const).map(([v, label]) => (
                  <Checkbox
                    key={v}
                    checked={f.serviceModes.includes(v)}
                    label={label}
                    onChange={(on) => setF({ ...f, serviceModes: on ? [...f.serviceModes, v] : f.serviceModes.filter((x) => x !== v) })}
                  />
                ))}
              </div>
            </Field>
            {/* FAZ 12C-3 — ödeme kapsamı: kart maliyeti daha yüksektir; örn. yalnız nakit kampanya. */}
            <Field label="Hangi ödeme yönteminde geçerli?" required error={errors.paymentScope} hint="Kapıda/iş yerinde nakit veya kart. İkisi de işaretliyse her ikisinde de geçerlidir." className="sm:col-span-2">
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {([["CASH_DOOR", "Nakit"], ["CARD_DOOR", "Kart"]] as const).map(([v, label]) => (
                  <Checkbox
                    key={v}
                    checked={f.paymentScope.includes(v)}
                    label={label}
                    onChange={(on) => setF({ ...f, paymentScope: on ? [...f.paymentScope, v] : f.paymentScope.filter((x) => x !== v) })}
                  />
                ))}
              </div>
            </Field>
            <Field label="Para birimi"><Select value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>
              {["TRY", "USD", "GEL", "EUR"].map((v) => <option key={v} value={v}>{v}</option>)}
            </Select></Field>
            {f.type === "PERCENT"
              ? <Field label="İndirim oranı (%)" error={errors.discountPercent}><Input type="number" min={1} max={70} value={f.discountPercent} invalid={!!errors.discountPercent} onChange={(e) => setF({ ...f, discountPercent: Number(e.target.value) })} /></Field>
              : <Field label="Sabit indirim (birim)" error={errors.discountAmountCents}><Input type="number" min={0} value={f.discountAmountCents} invalid={!!errors.discountAmountCents} onChange={(e) => setF({ ...f, discountAmountCents: Number(e.target.value) })} /></Field>}
            <Field label="Minimum sepet (birim)"><Input type="number" min={0} value={f.minBasketCents} onChange={(e) => setF({ ...f, minBasketCents: Number(e.target.value) })} /></Field>
            <Field label="Başlangıç"><Input type="date" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></Field>
            <Field label="Bitiş" error={errors.endsAt}><Input type="date" value={f.endsAt} invalid={!!errors.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
            <Field label="Saat başlangıç (ops.)"><Input type="time" value={f.timeStart} onChange={(e) => setF({ ...f, timeStart: e.target.value })} /></Field>
            <Field label="Saat bitiş (ops.)"><Input type="time" value={f.timeEnd} onChange={(e) => setF({ ...f, timeEnd: e.target.value })} /></Field>
            <Field label="Kullanım limiti"><Input type="number" min={1} value={f.usageLimit} onChange={(e) => setF({ ...f, usageLimit: Number(e.target.value) })} /></Field>
            <Field label="Müşteri başına"><Input type="number" min={1} value={f.perCustomerLimit} onChange={(e) => setF({ ...f, perCustomerLimit: Number(e.target.value) })} /></Field>
            <Field label="Uygun ürün/hizmetler" hint="Virgülle ayır" className="sm:col-span-2"><Input value={f.eligibleItems} onChange={(e) => setF({ ...f, eligibleItems: e.target.value })} /></Field>
            <Field label="İstisnalar" hint="Virgülle ayır" className="sm:col-span-2"><Input value={f.exclusions} onChange={(e) => setF({ ...f, exclusions: e.target.value })} /></Field>
            <Field label="Kampanya görseli" error={errors.imageUrl} hint="JPG, PNG veya WebP — en fazla 5MB. Görsel olmadan yayın yapılamaz. Yüklenen görsel herkese açık bucket'ta saklanır; bağlantıyı elle de girebilirsin." className="sm:col-span-2">
              <div className="flex gap-2">
                <Input value={f.imageUrl} invalid={!!errors.imageUrl} onChange={(e) => setF({ ...f, imageUrl: e.target.value })} placeholder="https://… veya görsel yükle" />
                <label className={`inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[4px] border-2 border-dashed px-3 text-[0.8rem] font-medium ${imgUploading ? "cursor-wait border-line text-muted" : "cursor-pointer border-line text-ink-700 hover:border-accent hover:text-accent"}`}>
                  <Icon.upload size={14} />
                  {imgUploading ? "Yükleniyor…" : "Yükle"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    disabled={imgUploading}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) void uploadCampaignImage(file);
                    }}
                  />
                </label>
              </div>
              {f.imageUrl ? <img src={f.imageUrl} alt="Kampanya görseli önizlemesi" className="mt-2 h-24 w-full rounded-[3px] border border-line object-cover" /> : null}
            </Field>
            <div className="sm:col-span-2"><Checkbox checked={f.qrEnabled} onChange={(v) => setF({ ...f, qrEnabled: v })} label="Bu kampanya için QR kodu oluştur" /></div>
          </div>
        )}
      </Dialog>

      <Dialog open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.status === "PUBLISHED" ? "Kampanyayı yayınla" : "Kampanyayı duraklat"}
        desc={confirm?.title}
        footer={<><Button variant="secondary" onClick={() => setConfirm(null)}>{t("common.cancel")}</Button>
          <Button onClick={async () => { if (confirm) { await post("/api/campaigns", { action: "status", id: confirm.id, status: confirm.status }, confirm.status === "PUBLISHED" ? "Yayınlandı" : "Duraklatıldı"); } setConfirm(null); }}>{t("common.confirm")}</Button></>}>
        <Notice tone={confirm?.status === "PUBLISHED" ? "info" : "warning"} icon={<Icon.alert size={16} />}>
          {confirm?.status === "PUBLISHED"
            ? "Yayınlanan kampanya moderasyon onayından sonra müşteriye görünür. Geçmiş kullanım kayıtları etkilenmez."
            : "Duraklatılan kampanya müşterilere gösterilmez; daha önce oluşmuş kayıtlar korunur."}
        </Notice>
      </Dialog>
    </div>
  );
}

/* ------------------- FAZ 12B — ÜRÜNLER (iki fiyat) ------------------ */

/** FAZ 12B — Ürün listesi + yeni ürün/düzenle/sil. İki fiyat: işletme içi (gel-al ve
 * rezervasyon) = priceCents, adrese teslim (paket servis) = deliveryPriceCents (boşsa
 * işletme içi fiyat geçerlidir). Sesli asistan ve sipariş route'u fiyatları bu listeden
 * teslimat tipine göre çözer. */
function ProductsSection({ d, post, lang }: { d: BD; post: (r: string, b: Record<string, unknown>, m: string) => Promise<unknown>; lang: Lang }) {
  const [openP, setOpenP] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [f, setF] = useState({ name: "", description: "", category: "", priceCents: 0, deliveryPriceCents: "" as string, imageUrl: "", active: true, options: "", kdvRate: "" as string, kdvIncluded: true });
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState<BD["products"][number] | null>(null);
  const toast = useToast();

  const products = d.products;
  // Mevcut ürün özel oranı (ör. %8 / %10,5) listede yoksa seçim korunur.
  const productRateOptions = (cur: string): string[] => {
    const base = KDV_RATE_OPTIONS.map(String);
    const v = cur.trim();
    if (v !== "" && !base.includes(v) && Number.isFinite(Number(v))) return [...base, v];
    return base;
  };

  function openNew() {
    setEditing(null);
    setF({ name: "", description: "", category: "", priceCents: 0, deliveryPriceCents: "", imageUrl: "", active: true, options: "", kdvRate: "", kdvIncluded: true });
    setOpenP(true);
  }
  function openEditRow(p: BD["products"][number]) {
    setEditing(p.id);
    setF({
      name: p.name,
      description: p.description ?? "",
      category: p.category ?? "",
      priceCents: p.priceCents / 100,
      deliveryPriceCents: p.deliveryPriceCents != null ? String(p.deliveryPriceCents / 100) : "",
      imageUrl: p.imageUrl ?? "",
      active: p.active,
      // FAZ 12C — ürün notları/ekstraları (virgülle) + ürün bazlı KDV + dahil/hariç.
      options: (p.options ?? []).join(", "),
      kdvRate: p.kdvRate != null ? String(p.kdvRate) : "",
      kdvIncluded: p.kdvIncluded === true,
    });
    setOpenP(true);
  }
  async function save() {
    if (f.name.trim().length < 2) {
      toast.push({ title: "Ürün adı en az 2 karakter olmalı", tone: "warning" });
      return;
    }
    if (!(f.priceCents >= 0)) {
      toast.push({ title: "İşletme içi fiyatı 0 veya daha büyük olmalı", tone: "warning" });
      return;
    }
    setBusy(true);
    await post(
      "/api/business",
      {
        action: "product_save",
        id: editing ?? undefined,
        name: f.name.trim(),
        description: f.description.trim() || undefined,
        category: f.category.trim() || undefined,
        // Form lira tutarındadır (kampanya formuyla aynı); DB'ye kuruş olarak gider.
        priceCents: Math.round(f.priceCents * 100),
        deliveryPriceCents: f.deliveryPriceCents.trim() === "" ? null : Math.round(Number(f.deliveryPriceCents) * 100),
        // FAZ 12C/13 — ürün notları/ekstraları (virgülle ayrılmış) + ürün bazlı KDV (boş = işletme varsayılanı) + dahil/hariç.
        options: f.options.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 20),
        kdvRate: f.kdvRate === "" ? null : Number(f.kdvRate),
        kdvIncluded: f.kdvIncluded,
        imageUrl: f.imageUrl.trim() || undefined,
        active: f.active,
      },
      editing ? "Ürün güncellendi" : "Ürün eklendi",
    );
    setBusy(false);
    setOpenP(false);
  }

  return (
    <div>
      <DashSectionHead
        eyebrow="İşletme"
        title="Ürünler"
        desc="Her ürün için iki fiyat tanımlanır: işletme içi (gel-al ve rezervasyon/içeride) ve adrese teslim (paket servis). Adrese teslim fiyatı boş bırakılırsa işletme içi fiyat geçerlidir. Siparişler ve sesli asistan fiyatları teslimat tipine göre buradan çözer."
        action={<Button icon={<Icon.plus size={15} />} onClick={openNew}>Yeni ürün</Button>}
      />
      {products.length ? (
        <Table>
          <thead>
            <tr><Th>Ürün</Th><Th>Kategori</Th><Th right>İşletme içi</Th><Th right>Adrese teslim</Th><Th>KDV</Th><Th>Durum</Th><Th>İşlem</Th></tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id}>
                <Td strong>
                  <span className="inline-flex items-center gap-2">
                    {p.imageUrl ? <img src={p.imageUrl} alt="" className="h-8 w-8 rounded-[3px] border border-line object-cover" /> : null}
                    <span>
                      {p.name}
                      {p.options?.length ? <span className="mt-0.5 block text-[0.7rem] font-normal text-muted">notlar: {p.options.join(", ")}</span> : null}
                    </span>
                  </span>
                </Td>
                <Td>{p.category ?? "—"}</Td>
                <Td right><span className="tabular">{money(p.discountPriceCents ?? p.priceCents, d.biz.currency as Currency, lang)}</span></Td>
                <Td right>
                  {p.deliveryPriceCents != null ? (
                    <span className="tabular">{money(p.deliveryPriceCents, d.biz.currency as Currency, lang)}</span>
                  ) : (
                    <span className="text-[0.8rem] text-muted">aynı fiyat</span>
                  )}
                </Td>
                <Td>
                  <span className="inline-flex flex-wrap items-center gap-1">
                    {p.kdvRate != null ? (
                      <Badge tone="neutral">%{p.kdvRate}</Badge>
                    ) : (
                      <span className="text-[0.78rem] text-muted">
                        varsayılan {d.biz.kdvRate != null ? `%${d.biz.kdvRate}` : "— (inceleme)"}
                      </span>
                    )}
                    {p.kdvIncluded ? <Badge tone="accent">KDV dahil</Badge> : <span className="text-[0.7rem] text-muted">hariç</span>}
                  </span>
                </Td>
                <Td><Badge tone={p.active ? "positive" : "neutral"}>{p.active ? "Aktif" : "Pasif"}</Badge></Td>
                <Td>
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => openEditRow(p)}>Düzenle</Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirmDel(p)}>Sil</Button>
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <Notice tone="neutral" className="mt-4">
          Henüz ürünün yok. &quot;Yeni ürün&quot; ile adı ve iki fiyatı tanımla — sesli asistan ve paket servis siparişleri bu listeden fiyat çözer.
        </Notice>
      )}

      <Dialog
        open={openP}
        onClose={() => setOpenP(false)}
        width="max-w-2xl"
        title={editing ? "Ürünü düzenle" : "Yeni ürün"}
        desc="İşletme içi fiyat gel-al ve içeride (rezervasyon) geçerlidir; adrese teslim fiyatı paket servis siparişlerinde kullanılır."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpenP(false)}>İptal</Button>
            <Button loading={busy} onClick={() => void save()} icon={<Icon.check size={15} />}>Kaydet</Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Ürün adı" className="sm:col-span-2">
            <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Örn. Tavuk Döner Dürüm" />
          </Field>
          <Field label="Kategori (ops.)">
            <Input value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} placeholder="Örn. Dürümler" />
          </Field>
          <Field label="İşletme içi fiyat (gel-al / rezervasyon)" hint="Kuruş değil, lira">
            <Input type="number" min={0} value={f.priceCents} onChange={(e) => setF({ ...f, priceCents: Number(e.target.value) })} />
          </Field>
          <Field label="Adrese teslim fiyat (paket servis)" hint="Boş bırakılırsa işletme içi fiyat geçerlidir" className="sm:col-span-2">
            <Input type="number" min={0} value={f.deliveryPriceCents} onChange={(e) => setF({ ...f, deliveryPriceCents: e.target.value })} placeholder="Aynı fiyat olacaksa boş bırak" />
          </Field>
          <Field label="Ürün notları / ekstraları (ops.)" hint="Virgülle ayır: Turşu, Biber, Ketçap, Mayonez — müşteri “turşu olmasın” diyerek tercihini belirtir; sipariş fişinde görünür" className="sm:col-span-2">
            <Textarea value={f.options} onChange={(e) => setF({ ...f, options: e.target.value })} rows={2} placeholder="Örn. Turşu, Biber, Ketçap, Mayonez" />
          </Field>
          <Field label="Ürün KDV oranı (%)" hint={`Boş bırakılırsa işletme varsayılanı${d.biz.kdvRate != null ? ` (%${d.biz.kdvRate})` : ""} kullanılır; ürün özel oranı işletme varsayılanıyla ezilmez`}>
            <Select value={f.kdvRate} onChange={(e) => setF({ ...f, kdvRate: e.target.value })}>
              <option value="">İşletme varsayılanı</option>
              {productRateOptions(f.kdvRate).map((r) => <option key={r} value={r}>%{r}</option>)}
            </Select>
          </Field>
          <Field label="KDV dahil mi?" hint="Menüde yazan fiyat KDV'yi içeriyorsa işaretli bırak: KDV fiyatın içinden ayrıştırılır (ör. 550 TL dahil, %10 → Matrah 500 + KDV 50 = 550). İşaretsizse menü fiyatına KDV eklenir (500 hariç + %10 → 550)">
            <Checkbox checked={f.kdvIncluded} onChange={(v) => setF({ ...f, kdvIncluded: v })} label="Satış fiyatı KDV dahil" />
          </Field>
          <Field label="Açıklama (ops.)" className="sm:col-span-2">
            <Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} rows={2} />
          </Field>
          <Field label="Görsel bağlantısı (ops.)" className="sm:col-span-2">
            <Input value={f.imageUrl} onChange={(e) => setF({ ...f, imageUrl: e.target.value })} placeholder="https://…" />
          </Field>
          <div className="sm:col-span-2"><Checkbox checked={f.active} onChange={(v) => setF({ ...f, active: v })} label="Ürün aktif (menüde ve sesli asistanda görünsün)" /></div>
        </div>
      </Dialog>

      <Dialog
        open={!!confirmDel}
        onClose={() => setConfirmDel(null)}
        title="Ürünü sil"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDel(null)}>Vazgeç</Button>
            <Button
              variant="danger"
              onClick={() => {
                if (confirmDel) void post("/api/business", { action: "product_delete", id: confirmDel.id }, "Ürün silindi");
                setConfirmDel(null);
              }}
            >
              Sil
            </Button>
          </>
        }
      >
        <p className="text-[0.9rem] text-ink-700">
          <strong>{confirmDel?.name}</strong> ürünü ve iki fiyatı silinecek. Geçmiş siparişler etkilenmez.
        </p>
      </Dialog>
    </div>
  );
}

/* ------------------- FAZ 12C/13 — SİPARİŞ AYARLARI (modlar/KDV/fiş) ------------------- */

const KDV_SOURCE_TR: Record<string, string> = {
  sector_default: "Sektör varsayılanı (içe aktarma)",
  admin: "Yönetici atadı",
  manual: "Manuel (işletme)",
};

/** FAZ 12C/13 — hangi sipariş modu açık (varsayılan: hiçbiri KAPALI), "sipariş
 * alıyorum" anahtarı, otomatik fiş yazdırma ve işletme KDV oranı + kaynağı. */
function OrderSettingsCard({ d, post }: { d: BD; post: (r: string, b: Record<string, unknown>, m: string) => Promise<unknown> }) {
  const biz = d.biz;
  const [f, setF] = useState({
    gelAl: biz.modeGelAl,
    rezerve: biz.modeRezerve,
    paketServis: biz.modePaketServis,
    accepting: biz.acceptingOrders,
    autoprint: biz.orderAutoprint,
    kdvRate: biz.kdvRate == null ? "" : String(biz.kdvRate),
    radius: biz.deliveryRadiusKm == null ? "" : String(biz.deliveryRadiusKm),
  });
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const businessRateOptions = (() => {
    const base = KDV_RATE_OPTIONS.map(String);
    const v = f.kdvRate.trim();
    if (v !== "" && !base.includes(v) && Number.isFinite(Number(v))) return [...base, v];
    return base;
  })();
  async function save() {
    if (!f.gelAl && !f.rezerve && !f.paketServis) {
      toast.push({ title: "En az bir sipariş modu açık olmalı", desc: "Hiçbiri kapalıyken müşteriler sipariş veremez; menüde sipariş görünmez.", tone: "warning" });
      return;
    }
    setBusy(true);
    await post(
      "/api/business",
      {
        action: "settings_save",
        modeGelAl: f.gelAl,
        modeRezerve: f.rezerve,
        modePaketServis: f.paketServis,
        acceptingOrders: f.accepting,
        orderAutoprint: f.autoprint,
        // Boş = oran seçilmedi (inceleme durumu korunur; 0 olarak gönderilmez).
        ...(f.kdvRate.trim() !== "" ? { kdvRate: Number(f.kdvRate) } : {}),
        deliveryRadiusKm: f.radius.trim() === "" ? null : f.radius.trim(),
      },
      "Sipariş ayarları kaydedildi",
    );
    setBusy(false);
  }
  return (
    <Card>
      <p className="font-display text-[1rem] font-bold">Sipariş ayarları</p>
      <p className="mt-1 text-[0.8rem] leading-relaxed text-muted">
        Sipariş almak istediğin modları işaretle (varsayılan: hepsi kapalı — müşteriler yalnız açık olanları görür ve sipariş verebilir).
      </p>
      <div className="mt-4 space-y-3">
        <Checkbox checked={f.gelAl} onChange={(v) => setF({ ...f, gelAl: v })} label="Gel-al / işletme içi sipariş" />
        <Checkbox checked={f.rezerve} onChange={(v) => setF({ ...f, rezerve: v })} label="Rezerve (ileri tarihli gel-al) sipariş" />
        <Checkbox checked={f.paketServis} onChange={(v) => setF({ ...f, paketServis: v })} label="Paket servis (adrese teslim) sipariş" />
      </div>
      <div className="mt-4 space-y-3 border-t border-line-soft pt-4">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[0.86rem] text-ink-700">Sipariş alıyorum (yoğunlukta kapatıp açabilirsin)</span>
          <Toggle checked={f.accepting} onChange={(v) => setF({ ...f, accepting: v })} label="Sipariş alıyorum" />
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[0.86rem] text-ink-700">Sipariş düştüğünde fişi otomatik yazdır (adisyon yazıcı)</span>
          <Toggle checked={f.autoprint} onChange={(v) => setF({ ...f, autoprint: v })} label="Otomatik fiş yazdırma" />
        </div>
        {f.paketServis ? (
          <Field label="Teslimat bölge sınırı (km)" hint={biz.lat != null ? "İşletme konumunun çevresinde, düz çizgi mesafesi olarak yarıçap. Boş bırakırsan sınır yok. Örn. 5 → 5 km çevre (yaklaşık 78 km² alan)." : "Önce Profil bölümünde adresi kaydet; işletme konumu olmadan sınır uygulanamaz."}>
            <Input inputMode="decimal" value={f.radius} placeholder="Örn. 5" onChange={(e) => setF({ ...f, radius: e.target.value })} />
          </Field>
        ) : null}
        <Field label="İşletme KDV oranı (%)" hint="Ürün bazlı oran girilmezse bu oran kullanılır (matrah − kampanya indirimi + KDV). Değiştirdiğinde kaynak 'Manuel' olur; sonraki içe aktarmalarda oran ezilmez.">
          <Select value={f.kdvRate} onChange={(e) => setF({ ...f, kdvRate: e.target.value })}>
            {f.kdvRate.trim() === "" ? <option value="">Seçilmedi — inceleme bekliyor</option> : null}
            {businessRateOptions.map((r) => <option key={r} value={r}>%{r}</option>)}
          </Select>
        </Field>
        <p className="flex flex-wrap items-center gap-1.5 text-[0.72rem] text-muted">
          Oran kaynağı:
          <Badge tone={biz.kdvRateSource === "manual" ? "neutral" : biz.kdvRateSource === "admin" ? "accent" : "positive"}>
            {KDV_SOURCE_TR[String(biz.kdvRateSource ?? "")] ?? "Belirtilmemiş"}
          </Badge>
          {biz.kdvVerifiedAt ? <span>· Doğrulama: {new Date(biz.kdvVerifiedAt).toLocaleDateString("tr-TR")}</span> : null}
        </p>
        {biz.kdvNeedsReview || biz.kdvRate == null ? (
          <Notice tone="warning" icon={<Icon.info size={16} />}>
            Sektör eşleşmediği için orana otomatik atanmadı. Yukarıdan oranı seçip kaydet; kaynak “Manuel” olur ve içe aktarmalarda korunur.
          </Notice>
        ) : null}
      </div>
      <div className="mt-4 border-t border-line-soft pt-4">
        <Button loading={busy} onClick={() => void save()} icon={<Icon.check size={15} />}>Ayarları kaydet</Button>
      </div>
    </Card>
  );
}

/* FAZ 13 — KDV raporu: sipariş kayıtlarındaki anlık görüntüden (geçmiş yeniden hesaplanmaz);
 * iptal/ret edilen siparişler hariç tutulur. Günlük / haftalık / aylık / tümü aralıkları. */
function KdvReportCard({ orders, currency, lang }: { orders: BD["orders"]; currency: Currency; lang: Lang }) {
  const [preset, setPreset] = useState<KdvReportPreset>("month");
  const report = useMemo(() => buildOrderKdvReport(orders, { preset }), [orders, preset]);
  const fmt = (c: number) => money(c, currency, lang);
  return (
    <Card className="mb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-display text-[1rem] font-bold">KDV raporu</p>
        <Tabs
          items={[
            { key: "today", label: "Günlük" },
            { key: "week", label: "Haftalık" },
            { key: "month", label: "Aylık" },
            { key: "all", label: "Tümü" },
          ]}
          value={preset}
          onChange={(v) => setPreset(v as KdvReportPreset)}
        />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-[6px] border border-line-soft p-2">
          <p className="text-[0.7rem] text-muted">Sipariş sayısı</p>
          <p className="tabular font-display text-[1.05rem] font-bold">{report.orderCount}</p>
        </div>
        <div className="rounded-[6px] border border-line-soft p-2">
          <p className="text-[0.7rem] text-muted">KDV hariç satış (matrah)</p>
          <p className="tabular font-display text-[1.05rem] font-bold">{fmt(report.matrahCents)}</p>
        </div>
        <div className="rounded-[6px] border border-line-soft p-2">
          <p className="text-[0.7rem] text-muted">Toplam KDV</p>
          <p className="tabular font-display text-[1.05rem] font-bold">{fmt(report.taxCents)}</p>
        </div>
        <div className="rounded-[6px] border border-line-soft p-2">
          <p className="text-[0.7rem] text-muted">KDV dahil toplam</p>
          <p className="tabular font-display text-[1.05rem] font-bold">{fmt(report.totalCents)}</p>
        </div>
      </div>
      {report.byRate.length ? (
        <ul className="mt-3 space-y-1 text-[0.8rem]">
          {report.byRate.map((b) => (
            <li key={b.rate == null ? "none" : String(b.rate)} className="flex flex-wrap justify-between gap-2 border-t border-line-soft pt-1">
              <span>
                <Badge tone={b.rate == null ? "neutral" : "accent"}>{b.rate == null ? "Oran belirtilmemiş" : `%${b.rate}`}</Badge>{" "}
                <span className="text-muted">{b.lineCount} kalem</span>
              </span>
              <span className="tabular text-muted">
                Matrah {fmt(b.matrahCents)} · KDV {fmt(b.taxCents)} · Toplam {fmt(b.totalCents)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-2 text-[0.7rem] text-muted">
        Geçmiş siparişler yeniden hesaplanmaz; sipariş anındaki KDV anlık görüntüsü kullanılır.
        {report.excludedCount > 0 ? ` İptal/ret edilen ${report.excludedCount} sipariş hariç tutuldu.` : ""}
      </p>
    </Card>
  );
}

/* ------------------- FAZ 12A — SİPARİŞLER (sesli asistan/web) ------------------ */

const ORDER_STATUS_TR: Record<string, string> = {
  NEW: "Yeni", CONFIRMED: "Onaylandı", REJECTED: "Reddedildi", PREPARING: "Hazırlanıyor",
  READY: "Hazır", COMPLETED: "Teslim edildi", CANCELLED: "İptal",
};
const ORDER_NEXT: Record<string, Array<{ status: string; label: string; variant?: "primary" | "secondary" | "danger" }>> = {
  NEW: [{ status: "CONFIRMED", label: "Onayla" }, { status: "REJECTED", label: "Reddet", variant: "danger" }],
  CONFIRMED: [{ status: "PREPARING", label: "Hazırlanıyor" }, { status: "CANCELLED", label: "İptal", variant: "secondary" }],
  PREPARING: [{ status: "READY", label: "Hazır" }],
  READY: [{ status: "COMPLETED", label: "Teslim edildi" }],
};

/** FAZ 12C-3 — paylaşımlı ses bağlamı: MOBİLDE ilk dokunuşta oluşturulur ve
 *  resume edilir. Sipariş bildirimi gelince zil sessiz kalmasın diye (iOS/
 *  Android otomatik oynatma kilidi: gesture'siz AudioContext suspended açılır). */
let bellAc: AudioContext | null = null;
function warmAudio() {
  try {
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) return;
    if (!bellAc) bellAc = new Ctor();
    if (bellAc.state === "suspended") void bellAc.resume().catch(() => undefined);
  } catch {
    /* yoksay */
  }
}
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", warmAudio, { once: true, passive: true });
  window.addEventListener("keydown", warmAudio, { once: true, passive: true });
}

/** FAZ 12C — sipariş düştüğünde çalınan kısa zil (Web Audio; anahtar/gömülü ses dosyası yok). */
function playOrderBell() {
  try {
    warmAudio();
    const ac = bellAc;
    if (!ac) return;
    const start = () => {
      const t0 = ac.currentTime;
      [0, 0.26].forEach((off, i) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = "sine";
        osc.frequency.value = i === 0 ? 880 : 1174.66;
        gain.gain.setValueAtTime(0.0001, t0 + off);
        gain.gain.exponentialRampToValueAtTime(0.3, t0 + off + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + off + 0.24);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(t0 + off);
        osc.stop(t0 + off + 0.3);
      });
    };
    if (ac.state === "suspended") void ac.resume().then(start).catch(() => undefined);
    else start();
  } catch {
    /* ses çalınamadı — yoksay (otomatik oynatma kuralı); bildirim yine görünür */
  }
}

/** FAZ 12C — adisyon fişi: yeni pencerede 80 mm düzeni + otomatik yazdırma.
 * Tarayıcı açılan pencerede yazdırmayı engelleyebilir; false dönerse zil + bildirim yeterlidir. */
function printOrderReceipt(x: Record<string, unknown>) {
  try {
    const w = window.open("", "_blank", "width=420,height=680");
    if (!w) return false;
    const esc = (s: unknown) =>
      String(s ?? "").replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c] as string);
    const tl = (c: unknown) => `${(Number(c ?? 0) / 100).toFixed(2)} TL`;
    const items = Array.isArray(x.items) ? (x.items as Array<Record<string, unknown>>) : [];
    const dt = String(x.delivery_type ?? "PAKET_SERVIS");
    const itemsHtml = items
      .map((it) => {
        const opts = Array.isArray(it.options) ? (it.options as Array<Record<string, unknown>>) : [];
        const optLine = opts.length
          ? `<div class="opt">${opts.map((o) => `${esc(o.name)}: ${o.wanted === false ? "OLMASIN" : "OLSUN"}`).join(" · ")}</div>`
          : "";
        return `<tr><td>${Number(it.qty ?? 1)} x ${esc(it.name)}${optLine}</td><td class="r">${tl(Number(it.qty ?? 1) * Number(it.unitPriceCents ?? 0))}</td></tr>`;
      })
      .join("");
    const discount = Number(x.discount_cents ?? 0);
    const breakdownHtml =
      `<tr><td>Matrah (KDV haric)</td><td class="r">${tl(x.subtotal_cents)}</td></tr>` +
      (discount > 0
        ? `<tr><td>Kampanya indirimi${x.campaign_title ? ` (${esc(x.campaign_title)})` : ""}</td><td class="r">-${tl(discount)}</td></tr>`
        : "") +
      `<tr><td>KDV</td><td class="r">+${tl(x.kdv_cents)}</td></tr>`;
    w.document.write(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Siparis fis #${esc(String(x.id ?? "").slice(0, 8))}</title>
<style>body{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;margin:0;padding:10px;width:280px}h1{font-size:14px;margin:0 0 2px}p{margin:0 0 2px}hr{border:0;border-top:1px dashed #000;margin:6px 0}table{width:100%;border-collapse:collapse}td{vertical-align:top;padding:1px 0}td.r{text-align:right}.opt{font-size:10px;color:#444}.big{font-weight:700;font-size:13px}</style></head><body>
<h1>${esc(x.business_name ?? "SIPARIS")}</h1>
<p>#${esc(String(x.id ?? "").slice(0, 8))} · ${new Date(String(x.created_at ?? Date.now())).toLocaleString("tr-TR")}</p>
<p>TIP: ${dt === "GEL_AL" ? "GEL-AL (isletme ici)" : dt === "REZERVE" ? "REZERVE (ileri tarihli gel-al)" : "PAKET SERVIS (adrese teslim)"}</p>
${dt === "REZERVE" && x.reserved_at ? `<p><strong>REZERVE SAAT: ${new Date(String(x.reserved_at)).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</strong></p>` : ""}
<p>ODEME: ${String(x.payment_method) === "CARD_DOOR" ? (dt === "PAKET_SERVIS" ? "Kapida kart" : "Is yerinde kart") : dt === "PAKET_SERVIS" ? "Kapida nakit" : "Is yerinde nakit"}</p>
<hr>
<p><strong>${esc(x.customer_name)}</strong> · ${esc(x.customer_phone)}</p>
${x.address ? `<p>Adres: ${esc(x.address)}</p>` : ""}
${x.note ? `<p>Not: ${esc(x.note)}</p>` : ""}
<hr>
<table>${itemsHtml}</table>
<hr>
<table>${breakdownHtml}<tr class="big"><td>ODENECEK TOPLAM</td><td class="r">${tl(x.total_cents)}</td></tr></table>
<hr><p style="font-size:10px">DampingVar odeme almaz; odeme musteri ile isletme arasinda yapilir.</p>
</body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 350);
    return true;
  } catch {
    return false;
  }
}

/** FAZ 12A — Sesli asistan/web siparişleri: kapıda ödeme; DampingVar ödeme almaz.
 * FAZ 12B — siparişler teslimat tipine göre filtrelenir (gel-al / adrese teslim).
 * FAZ 12C — sipariş düştüğünde ZİL + otomatik fiş yazdırma; REZERVE modu;
 *           yoğunlukta "siparişi durdur/başlat"; döküm (matrah/indirim/KDV) ve ürün notları. */
function OrdersSection({ d, post, lang }: { d: BD; post: (r: string, b: Record<string, unknown>, m: string) => Promise<unknown>; lang: Lang }) {
  const [filter, setFilter] = useState<"ACTIVE" | "ALL">("ACTIVE");
  const [dtFilter, setDtFilter] = useState<"ALL" | "GEL_AL" | "REZERVE" | "PAKET_SERVIS">("ALL");
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  // FAZ 11 deseni: realtime — yalnızca kendi işletmenizin sipariş INSERT'leri duyulur.
  useEffect(() => {
    const sb = getBrowserSupabase();
    let disposed = false;
    let ch: ReturnType<typeof sb.channel> | null = null;
    void sb.auth.getSession().then(() => {
      if (disposed) return;
      ch = sb
        .channel(`orders-${d.biz.id}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "orders", filter: `business_id=eq.${d.biz.id}` },
          (payload) => {
            const x = payload.new as Record<string, unknown>;
            // FAZ 12C — sipariş düştüğünde zil sesi (her zaman açık) + otomatik fiş.
            playOrderBell();
            if (d.biz.orderAutoprint) {
              const printed = printOrderReceipt({ ...x, business_name: d.biz.name });
              if (!printed) {
                toastRef.current.push({ title: "Fiş penceresi engellendi", desc: "Tarayıcı açılır pencere/yazdırma iznini kontrol et; ayarlardan otomatik yazdırmayı kapatabilirsin.", tone: "warning" });
              }
            }
            toastRef.current.push({
              title: "Yeni sipariş",
              desc: `${String(x.customer_name ?? "")} · ${Math.round(Number(x.total_cents ?? 0) / 100)} ₺`,
              tone: "positive",
            });
            setTimeout(() => window.location.reload(), 1200);
          },
        )
        .subscribe();
    });
    return () => {
      disposed = true;
      if (ch) void sb.removeChannel(ch);
    };
  }, [d.biz.id, d.biz.orderAutoprint, d.biz.name]);

  const open = d.orders.filter((o) => !["COMPLETED", "REJECTED", "CANCELLED"].includes(o.status));
  const base = filter === "ACTIVE" ? open : d.orders;
  // FAZ 12B/12C — teslimat tipi süzgeci: gel-al (işletme içi) / rezerve / adrese teslim.
  const rows = dtFilter === "ALL" ? base : base.filter((o) => (o.deliveryType ?? "PAKET_SERVIS") === dtFilter);

  return (
    <div>
      {d.orderQuota && !canTakeOrder(d.orderQuota) ? (
        <Notice tone="danger" icon={<Icon.alert size={16} />} className="mb-5">
          Sipariş kotan ve bakiyen bitti; müşteriler şu an yeni sipariş veremiyor.{" "}
          <a href="/panel?s=plans" className="font-semibold underline">Bakiye ekle</a>
        </Notice>
      ) : null}
      <DashSectionHead
        eyebrow="Operasyon"
        title="Siparişler"
        desc="Sesli asistan ve web siparişleri; teslimat tipine göre gel-al (işletme içi), rezerve ve adrese teslim (paket servis) olarak süzülebilir. Ödemeyi müşteri iş yerinde/kapıda yapar; DampingVar ödeme almaz."
        action={
          <div className="flex items-center gap-2">
            <Badge tone={open.length ? "warning" : "neutral"}>{open.length} açık</Badge>
            {/* FAZ 12C — yoğunlukta siparişi durdur/başlat (ayarlar > sipariş ayarlarıyla aynı anahtar). */}
            <Button
              size="sm"
              variant={d.biz.acceptingOrders ? "danger" : "primary"}
              onClick={() =>
                void post(
                  "/api/business",
                  { action: "settings_save", acceptingOrders: !d.biz.acceptingOrders },
                  d.biz.acceptingOrders ? "Sipariş alımı durduruldu — yeni sipariş alınmıyor" : "Sipariş alımı başlatıldı",
                )
              }
            >
              {d.biz.acceptingOrders ? "Sipariş almayı durdur" : "Sipariş almayı başlat"}
            </Button>
          </div>
        }
      />
      {!d.biz.acceptingOrders ? (
        <Notice tone="warning" icon={<Icon.info size={16} />} className="mb-4">
          Şu an <strong>sipariş almıyorsun</strong> — müşteriler sipariş veremez. Yoğunluk bittiğinde “Sipariş almayı başlat” ile aç.
        </Notice>
      ) : null}
      {!d.biz.modeGelAl && !d.biz.modeRezerve && !d.biz.modePaketServis ? (
        <Notice tone="warning" icon={<Icon.info size={16} />} className="mb-4">
          Hiçbir sipariş modu açık değil — müşteriler sipariş veremez. Ayarlar → Sipariş ayarları bölümünden modları aç.
        </Notice>
      ) : null}
      <KdvReportCard orders={d.orders} currency={d.biz.currency as Currency} lang={lang} />
      <Tabs
        items={[{ key: "ACTIVE", label: "Açık" }, { key: "ALL", label: "Tümü", count: d.orders.length }]}
        value={filter}
        onChange={(v) => setFilter(v as "ACTIVE" | "ALL")}
      />
      <Tabs
        items={[
          { key: "ALL", label: "Tüm siparişler" },
          { key: "GEL_AL", label: "Gel-al", count: base.filter((o) => o.deliveryType === "GEL_AL").length },
          { key: "REZERVE", label: "Rezerve", count: base.filter((o) => o.deliveryType === "REZERVE").length },
          { key: "PAKET_SERVIS", label: "Paket servis (adrese teslim)", count: base.filter((o) => o.deliveryType === "PAKET_SERVIS").length },
        ]}
        value={dtFilter}
        onChange={(v) => setDtFilter(v as "ALL" | "GEL_AL" | "REZERVE" | "PAKET_SERVIS")}
      />
      {rows.length ? (
        <div className="mt-4">
          {rows.map((o) => (
            <Card key={o.id} className="mb-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-display text-[1rem] font-bold">
                    {o.customerName}{" "}
                    {o.source === "VOICE" ? <Badge tone="accent">Sesli asistan</Badge> : <Badge tone="neutral">Web</Badge>}{" "}
                    {o.deliveryType === "GEL_AL" ? <Badge tone="positive">Gel-al</Badge> : o.deliveryType === "REZERVE" ? <Badge tone="accent">Rezerve</Badge> : <Badge tone="neutral">Paket servis</Badge>}
                    {/* FAZ 12C-3 — rezerve saati (masa planı). */}
                    {o.deliveryType === "REZERVE" && o.reservedAt ? (
                      <span className="tabular ml-1 rounded-[3px] bg-accent-soft px-2 py-0.5 text-[0.72rem] font-semibold text-accent-700">
                        Saat: {new Date(o.reservedAt).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-1 text-[0.82rem] text-muted">
                    <a href={`tel:${o.customerPhone}`} className="link-sweep">{o.customerPhone}</a>
                    {" · "}{relative(new Date(o.createdAt), lang)}
                    {o.customerDistrict ? ` · ${o.customerDistrict}` : ""}
                  </p>
                </div>
                <Badge tone={o.status === "NEW" ? "warning" : o.status === "COMPLETED" ? "positive" : ["REJECTED", "CANCELLED"].includes(o.status) ? "neutral" : "accent"}>
                  {ORDER_STATUS_TR[o.status] ?? o.status}
                </Badge>
              </div>
              <ul className="mt-2 space-y-0.5 text-[0.86rem]">
                {o.items.map((it, i) => (
                  <li key={i}>
                    {it.qty ?? 1} × {it.name}{" "}
                    <span className="tabular text-muted">({Math.round(((it.qty ?? 1) * (it.unitPriceCents ?? 0)) / 100)} ₺)</span>
                    {/* FAZ 12C — ürün notları/ekstraları ("turşu olmasın" gibi tercihler). */}
                    {Array.isArray(it.options) && it.options.length ? (
                      <span className="mt-0.5 block text-[0.72rem]">
                        {it.options.map((o2, j) => (
                          <span key={j} className={`mr-1 rounded-full border px-1.5 py-0.5 ${o2.wanted ? "border-positive/40 text-positive" : "border-line text-muted line-through"}`}>
                            {o2.name}{o2.wanted ? "" : " ✕"}
                          </span>
                        ))}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[0.9rem] font-semibold">
                Toplam {Math.round(o.totalCents / 100)} ₺ · {o.deliveryType === "PAKET_SERVIS" ? (o.paymentMethod === "CARD_DOOR" ? "Kapıda kart" : "Kapıda nakit") : (o.paymentMethod === "CARD_DOOR" ? "İş yerinde kart" : "İş yerinde nakit")}
              </p>
              {/* FAZ 12C — döküm: matrah − kampanya indirimi + KDV = ödenecek. */}
              {o.discountCents > 0 || o.kdvCents > 0 ? (
                <p className="mt-0.5 text-[0.76rem] text-muted tabular">
                  Matrah {Math.round(o.subtotalCents / 100)} ₺
                  {o.discountCents > 0 ? ` · ${o.campaignTitle ? `${o.campaignTitle}: ` : "indirim: "}−${Math.round(o.discountCents / 100)} ₺` : ""}
                  {" · "}KDV +{Math.round(o.kdvCents / 100)} ₺ · ödenecek <strong className="text-ink">{Math.round(o.totalCents / 100)} ₺</strong>
                </p>
              ) : null}
              {o.address ? <p className="mt-1 text-[0.82rem] text-muted">Adres: {o.address}{o.note ? ` · Not: ${o.note}` : ""}</p> : null}
              {!o.address && o.note ? <p className="mt-1 text-[0.82rem] text-muted">Not: {o.note}</p> : null}
              {ORDER_NEXT[o.status]?.length ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {ORDER_NEXT[o.status].map((a) => (
                    <Button
                      key={a.status}
                      size="sm"
                      variant={a.variant ?? "primary"}
                      onClick={() => void post("/api/business", { action: "order_status", id: o.id, status: a.status }, "Sipariş durumu güncellendi")}
                    >
                      {a.label}
                    </Button>
                  ))}
                </div>
              ) : null}
            </Card>
          ))}
        </div>
      ) : (
        <Notice tone="neutral" className="mt-4">Henüz sipariş yok. İşletme sayfadaki Sesli Asistan müşterilere sipariş aldırtır.</Notice>
      )}
    </div>
  );
}

function AdvertisingSection({ d, lang, post }: { d: BD; lang: Lang; post: (r: string, b: Record<string, unknown>, m: string) => Promise<unknown> }) {
  const [f, setF] = useState({ name: "", placement: "ANASAYFA", district: d.biz.district, budgetCents: 250000, endsAt: "" });
  const [brief, setBrief] = useState("");
  const toast = useToast();
  // Düzeltme: bu bölümün eyebrow'u yanlışlıkla profil anahtarını (biz.profile)
  // kullanıyordu; reklam bölümüne ait biz.advertising anahtarı TR/EN/KA'da mevcut.
  const t = makeT(lang);

  // AI Büyüme Asistanı — kabul edilmiş öneri sonrası mevcut reklam formunu doldurma.
  useEffect(() => {
    const raw = sessionStorage.getItem("dv:growth:ad");
    if (!raw) return;
    sessionStorage.removeItem("dv:growth:ad");
    try {
      const parsed = JSON.parse(raw) as { draft?: { name?: string; placement?: string; district?: string; budgetCents?: number; endsAt?: string; brief?: string } };
      const dr = parsed.draft;
      if (!dr) return;
      setF((prev) => ({
        ...prev,
        name: dr.name ?? prev.name,
        placement: dr.placement ?? prev.placement,
        district: dr.district ?? prev.district,
        budgetCents: dr.budgetCents ?? prev.budgetCents,
        endsAt: dr.endsAt ?? prev.endsAt,
      }));
      setBrief(dr.brief ?? "");
      toast.push({ title: "AI taslağı reklam formuna aktarıldı", desc: "Bütçe ve tarihleri gözden geçir; talep yönetici onayından geçer.", tone: "positive" });
    } catch {
      // bozuk veri — yoksay
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div>
      <DashSectionHead eyebrow={t("biz.advertising")} title="Reklam ve görünürlük" desc="Kategori, şehir, ilçe ve tarih bazlı görünürlük satın al. Reklam talebi yönetici onayıyla yayına girer." />
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div>
          {d.ads.map((a) => (
            <Card key={a.id} className="mb-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="font-display text-[1.02rem] font-bold">{a.name}</p><p className="mt-1 text-[0.8rem] text-muted">{a.placement} · {a.district ?? "—"} · bütçe {money(a.budgetCents, a.currency as Currency, lang)}</p></div>
                <StatusBadge status={a.status} lang={lang} />
              </div>
              {a.brief ? <pre className="mt-2 whitespace-pre-wrap rounded-[3px] bg-canvas p-2.5 font-sans text-[0.78rem] leading-relaxed text-muted">{a.brief}</pre> : null}
              <div className="mt-3 grid grid-cols-3 gap-3 border-t border-line-soft pt-3 text-center">
                {[["Gösterim", num(a.impressions, lang)], ["Tıklama", num(a.clicks, lang)], ["CTR", pct(a.impressions ? a.clicks / a.impressions : 0, 2)]].map(([l, v]) => (
                  <div key={l}><p className="tabular text-[1.1rem] font-semibold">{v}</p><p className="text-[0.7rem] uppercase tracking-[0.1em] text-muted">{l}</p></div>
                ))}
              </div>
            </Card>
          ))}
          {d.ads.length === 0 ? <EmptyState icon={<Icon.megaphone size={22} />} title="Reklam kaydın yok" /> : null}
        </div>
        <Card>
          <p className="font-display text-[1rem] font-bold">Yeni reklam talebi</p>
          <form className="mt-4 grid gap-4" onSubmit={async (e) => { e.preventDefault(); await post("/api/business", { action: "ad_request", ...f, brief: brief.trim() || undefined }, "Reklam talebi oluşturuldu (onay bekliyor)"); }}>
            <Field label="Reklam adı"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Kadıköy akşam görünürlüğü" /></Field>
            <Field label="Yerleşim"><Select value={f.placement} onChange={(e) => setF({ ...f, placement: e.target.value })}>
              {["ANASAYFA", "KATEGORI", "BOLGE", "KAMPANYA", "ARAMA"].map((v) => <option key={v} value={v}>{v}</option>)}</Select></Field>
            <Field label="İlçe"><Input value={f.district} onChange={(e) => setF({ ...f, district: e.target.value })} /></Field>
            <Field label="Bütçe (isteğe bağlı)"><Input type="number" min={0} value={f.budgetCents / 100} onChange={(e) => setF({ ...f, budgetCents: Math.round(Number(e.target.value) * 100) })} /></Field>
            <Field label="Bitiş"><Input type="date" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
            <Field label="Reklam metni ve hedefleme brief'i" hint="İsteğe bağlı — AI Büyüme Asistanı taslağı otomatik doldurur (amaç, hedef kitle, metin, görsel ihtiyacı)." className="sm:col-span-2">
              <Textarea rows={4} value={brief} onChange={(e) => setBrief(e.target.value)} />
            </Field>
            <Button type="submit">Talebi gönder</Button>
          </form>
          <Notice tone="warning" className="mt-4" icon={<Icon.alert size={16} />}>
            Site içi reklam ve kampanyalar abonelik paketine dahildir; ekstra ücret uygulanmaz. Form ile gönderilen talepler yönetici onayıyla yayına girer; AI metni “Onayla ve yayınla” ile doğrudan yayına alınır.
          </Notice>
        </Card>
      </div>
    </div>
  );
}

/* ------------------- AI BÜYÜME ASİSTANI (20.10.2026 isteği) ------------------ */

const AREA_TR: Record<string, string> = { GROWTH: "Büyüme", VISIBILITY: "Görünürlük", ACQUISITION: "Müşteri kazanımı", SALES: "Satış" };
const TASK_STATUS_TR: Record<string, string> = {
  NEW: "Yeni", IN_PROGRESS: "Devam ediyor", WAITING_OWNER: "Bilgi/onay bekleniyor",
  WAITING_APPROVAL: "Onay bekliyor", WAITING_PUBLISH: "Yayın bekliyor", DONE: "Tamamlandı", CANCELLED: "İptal edildi",
};
type GTask = { step?: number; title?: string; status?: string; owner?: string; due?: string | null; sourceTable?: string | null; sourceId?: string | null };
type GPlan = { kind?: string; aiAction?: string; goal?: string; fields?: Record<string, string | number>; draft?: { name?: string; placement?: string; district?: string; budgetCents?: number; endsAt?: string; brief?: string } };

/**
 * Büyüme Asistanı — AI Pazarlama bölümünün içindedir (ayrı panel DEĞİL).
 * Akış: analiz → en fazla 3 öneri kartı (Evet/Hayır) → görev listesi →
 * mevcut formları doldurma (kampanya/reklam) → mevcut AI araçlarını
 * yönlendirme → medya kontrol listesi → mevcut notifications bildirimleri.
 * Hiçbir öneri otomatik yayın YAPMAZ; tümü işletme onaylıdır.
 */
function GrowthAssistant({ d, post, videos }: { d: BD; post: (r: string, b: Record<string, unknown>, m: string) => Promise<unknown>; videos: StudioVideo[] }) {
  const [analysing, setAnalysing] = useState(false);
  const [answering, setAnswering] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const toast = useToast();

  const proposed = d.growth.filter((r) => r.status === "PROPOSED");
  const accepted = d.growth.filter((r) => r.status === "ACCEPTED" || r.status === "COMPLETED");
  const rejectedList = d.growth.filter((r) => r.status === "REJECTED");
  const unread = d.notifications.filter((n) => !n.read);

  async function answer(rec: (typeof d.growth)[number], yes: boolean) {
    setAnswering(rec.id);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "growth_answer", id: rec.id, answer: yes ? "yes" : "no", reason: yes ? undefined : reason || undefined }),
      });
      const json = await res.json().catch(() => ({ ok: false }) as Record<string, unknown>);
      if (!json.ok) {
        toast.push({ title: String(json.error ?? "İşlem başarısız"), tone: "danger" });
        setAnswering(null);
        return;
      }
      const plan = rec.plan as GPlan;
      if (yes && plan?.kind === "campaign" && plan.fields) {
        toast.push({ title: "Görevler oluşturuldu — kampanya formu doldurulacak", tone: "positive" });
        sessionStorage.setItem("dv:growth:campaign", JSON.stringify({ fields: plan.fields }));
        window.location.href = "/panel?s=campaigns";
        return;
      }
      if (yes && plan?.kind === "ad" && plan.draft) {
        toast.push({ title: "Görevler oluşturuldu — reklam formu doldurulacak", tone: "positive" });
        sessionStorage.setItem("dv:growth:ad", JSON.stringify({ draft: plan.draft }));
        window.location.href = "/panel?s=advertising";
        return;
      }
      toast.push({ title: yes ? "Öneri kabul edildi — görevler oluşturuldu" : "Ret kaydedildi", tone: "positive" });
      window.location.reload();
    } catch {
      toast.push({ title: "Ağ hatası oluştu", tone: "danger" });
      setAnswering(null);
    }
    setRejecting(null);
    setReason("");
  }

  function checklistFor(rec: (typeof d.growth)[number]) {
    const plan = rec.plan as GPlan;
    const needsImage = plan?.kind === "campaign" || plan?.kind === "ad";
    const hasProductImages = d.products.some((p) => p.imageUrl);
    const hasBranding = Boolean(d.biz.logoText || (d.biz.description ?? "").trim());
    const approvedContents = d.contents.filter((c) => c.status === "APPROVED").length;
    const items: Array<{ label: string; ok: boolean | null; hint: string }> = [
      { label: "Kampanya veya reklam görseli gerekli mi?", ok: needsImage ? null : true, hint: needsImage ? "Evet — görsel olmadan kampanya/reklam yayına girmez." : "Bu öneri için görsel zorunlu değil." },
      d.products.length
        ? { label: "Ürün fotoğrafı yüklendi mi?", ok: hasProductImages, hint: hasProductImages ? "En az bir ürün fotoğrafı var." : "Ürün fotoğrafı yok — dönüşüm için güçlü önerilir." }
        : { label: "Ürün fotoğrafı yüklendi mi?", ok: null, hint: "Ürün listesi yok; önce listeyi tamamla." },
      { label: "Video yüklendi mi?", ok: videos.length > 0 || d.videosCount > 0, hint: videos.length || d.videosCount ? "Video var (stüdyo)." : "Video yok — senaryo hazır, telefon çekimini stüdyoya yükleyebilirsin." },
      { label: "Logo ve işletme bilgileri yeterli mi?", ok: hasBranding, hint: hasBranding ? "Profil bilgileri yeterli." : "Profil açıklaması eksik." },
      { label: "İçerik önizlemesi onaylandı mı?", ok: approvedContents > 0, hint: approvedContents > 0 ? `${approvedContents} onaylı içerik var.` : "AI Pazarlama listesinden taslakları onayla." },
    ];
    return items;
  }

  return (
    <div className="mb-6">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-display text-[1.1rem] font-bold">Büyüme Asistanı</p>
            <p className="mt-1 max-w-[70ch] text-[0.85rem] leading-relaxed text-muted">
              İşletme verilerin (profil, ürünler, görüntülenme, QR, kampanyalar) analiz edilir; en fazla 3 öncelikli öneri sunulur.
              Öneriler yalnızca taslaktır — kampanya, reklam ve içerik yalnızca sen onaylarsan oluşur. Satış artışı garanti edilmez.
            </p>
          </div>
          <Button icon={<Icon.spark size={15} />} loading={analysing} onClick={async () => { setAnalysing(true); await post("/api/ai", { action: "growth" }, "Analiz tamamlandı — öneriler hazır"); setAnalysing(false); }}>
            İşletmemi analiz et
          </Button>
        </div>
      </Card>

      {proposed.length ? (
        <div className="mt-4 grid gap-4 xl:grid-cols-3">
          {proposed.map((rec) => (
            <Card key={rec.id}>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="accent">{AREA_TR[rec.area] ?? rec.area}</Badge>
                {rec.alternativeFor ? <Badge tone="neutral">Alternatif</Badge> : null}
                {answering === rec.id ? <Badge tone="warning">İşleniyor…</Badge> : null}
              </div>
              <p className="mt-2 font-display text-[1.02rem] font-bold leading-snug">{rec.title}</p>
              <dl className="mt-3 space-y-2 text-[0.82rem] leading-relaxed">
                {([["Sorun / fırsat", rec.problem], ["Neden önerildi", rec.why], ["Beklenen fayda", rec.benefit], ["Bütçe / maliyet", rec.cost], ["İstenen materyaller", rec.materials]] as Array<[string, string]>).map(([k, v]) => (
                  <div key={k}><dt className="text-[0.7rem] font-semibold uppercase tracking-[0.1em] text-muted">{k}</dt><dd className="text-ink-700">{v}</dd></div>
                ))}
              </dl>
              <p className="mt-3 text-[0.7rem] font-semibold uppercase tracking-[0.1em] text-muted">Uygulanacak adımlar</p>
              <ol className="mt-1 list-decimal space-y-1 pl-4 text-[0.8rem] text-ink-700">
                {rec.steps.map((s, i) => <li key={i}>{s}</li>)}
              </ol>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" icon={<Icon.check size={14} />} loading={answering === rec.id} onClick={() => void answer(rec, true)}>Evet, uygula</Button>
                <Button size="sm" variant="secondary" disabled={answering === rec.id} onClick={() => { setRejecting(rejecting === rec.id ? null : rec.id); setReason(""); }}>Hayır, geç</Button>
              </div>
              {rejecting === rec.id ? (
                <div className="mt-3 rounded-[4px] border border-line bg-canvas p-3">
                  <Field label="Reddetme nedeni (isteğe bağlı)" hint="AI bu nedeni dikkate alır; aynı öneri bir daha sunulmaz, alternatif önerilir.">
                    <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Örn. bütçem yok, bu sezon istemiyorum…" />
                  </Field>
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" variant="danger" loading={answering === rec.id} onClick={() => void answer(rec, false)}>Reddi gönder</Button>
                    <Button size="sm" variant="ghost" onClick={() => setRejecting(null)}>Vazgeç</Button>
                  </div>
                </div>
              ) : null}
            </Card>
          ))}
        </div>
      ) : (
        <Notice tone="info" className="mt-4" icon={<Icon.info size={16} />}>
          Bekleyen öneri yok. Yeni öneriler için &quot;İşletmemi analiz et&quot;e bas — verilerin değiştiğinde motor yeni fırsatlar sunar.
        </Notice>
      )}

      {accepted.length ? (
        <div className="mt-4 space-y-4">
          {accepted.map((rec) => {
            const tasks = (rec.tasks as GTask[]) ?? [];
            const doneCount = tasks.filter((t) => t.status === "DONE" || t.status === "CANCELLED").length;
            const plan = rec.plan as GPlan;
            return (
              <Card key={rec.id}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={rec.status === "COMPLETED" ? "neutral" : "accent"}>{AREA_TR[rec.area] ?? rec.area}</Badge>
                    <p className="font-display text-[1rem] font-bold">{rec.title}</p>
                  </div>
                  <span className="text-[0.8rem] text-muted">Görevler: <strong className="tabular text-ink">{doneCount}/{tasks.length}</strong></span>
                </div>
                <div className="mt-2"><Progress value={tasks.length ? (doneCount / tasks.length) * 100 : 0} /></div>
                <div className="mt-3 grid gap-4 lg:grid-cols-2">
                  <div>
                    <p className="text-[0.7rem] font-semibold uppercase tracking-[0.1em] text-muted">Görev listesi</p>
                    <ul className="mt-2 space-y-1.5">
                      {tasks.map((t) => (
                        <li key={t.step} className="flex flex-wrap items-center gap-2 border-b border-line-soft pb-1.5 text-[0.82rem] last:border-0">
                          <span className="tabular w-5 shrink-0 text-muted">{t.step}.</span>
                          <span className="min-w-0 flex-1 text-ink-700">{t.title}</span>
                          <Badge tone={t.status === "DONE" ? "neutral" : t.status === "CANCELLED" ? "neutral" : "warning"}>{TASK_STATUS_TR[String(t.status)] ?? t.status}</Badge>
                          {t.status !== "DONE" && t.status !== "CANCELLED" ? (
                            <Button size="sm" variant="ghost" onClick={() => void post("/api/ai", { action: "growth_task_update", id: rec.id, step: t.step, status: "DONE" }, "Görev tamamlandı")}>Tamamlandı</Button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {plan?.kind === "campaign" ? <Button size="sm" variant="secondary" icon={<Icon.tag size={14} />} onClick={() => { window.location.href = "/panel?s=campaigns"; }}>Kampanya bölümüne git</Button> : null}
                      {plan?.kind === "ad" ? <Button size="sm" variant="secondary" icon={<Icon.megaphone size={14} />} onClick={() => { window.location.href = "/panel?s=advertising"; }}>Reklam bölümüne git</Button> : null}
                      <Button size="sm" variant="ghost" icon={<Icon.video size={14} />} onClick={() => { window.location.href = "/panel?s=studio"; }}>Video stüdyosu</Button>
                    </div>
                  </div>
                  <div>
                    <p className="text-[0.7rem] font-semibold uppercase tracking-[0.1em] text-muted">Materyal kontrol listesi</p>
                    <ul className="mt-2 space-y-1.5">
                      {checklistFor(rec).map((c) => (
                        <li key={c.label} className="flex items-start gap-2 text-[0.82rem]">
                          <span className={c.ok === true ? "text-[#0e9f6e]" : c.ok === false ? "text-warning" : "text-muted"}>{c.ok === true ? "✓" : c.ok === false ? "✗" : "—"}</span>
                          <span><span className="text-ink-700">{c.label}</span> <span className="text-muted">{c.hint}</span></span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : null}

      {rejectedList.length ? (
        <Card className="mt-4">
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.1em] text-muted">Reddedilen öneriler (tekrar sunulmaz)</p>
          <ul className="mt-2 space-y-1 text-[0.82rem]">
            {rejectedList.slice(0, 6).map((r) => (
              <li key={r.id} className="text-muted">— <span className="text-ink-700">{r.title}</span>{r.rejectedReason ? ` · neden: ${r.rejectedReason}` : ""}</li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card className="mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.1em] text-muted">Bildirimler{unread.length ? ` · ${unread.length} okunmamış` : ""}</p>
          {unread.length ? (
            <Button size="sm" variant="ghost" onClick={() => void post("/api/ai", { action: "growth_notifications", read: "all" }, "Tümü okundu işaretlendi")}>Tümünü okundu işaretle</Button>
          ) : null}
        </div>
        <ul className="mt-2 space-y-1.5">
          {d.notifications.slice(0, 8).map((n) => (
            <li key={n.id} className={`flex flex-wrap items-center gap-2 border-b border-line-soft pb-1.5 text-[0.82rem] last:border-0 ${n.read ? "" : "font-semibold"}`}>
              <span className="text-ink-700">{n.title}</span>
              {n.body ? <span className="text-muted">{n.body}</span> : null}
              {!n.read ? <Badge tone="accent">yeni</Badge> : null}
              {n.link ? <Button size="sm" variant="ghost" onClick={() => { window.location.href = String(n.link); }}>Git</Button> : null}
            </li>
          ))}
          {!d.notifications.length ? <li className="py-2 text-[0.84rem] text-muted">Henüz bildirim yok.</li> : null}
        </ul>
      </Card>
    </div>
  );
}

function AiSection({ d, post, videos }: { d: BD; post: (r: string, b: Record<string, unknown>, m: string) => Promise<unknown>; videos: StudioVideo[] }) {
  const [goal, setGoal] = useState("Bu hafta müşteri sayısını artırmak istiyorum.");
  const [busy, setBusy] = useState<string | null>(null);
  const actions = [
    { key: "ads", icon: <Icon.megaphone size={15} />, label: "Reklam metni üret (5 varyasyon)" },
    { key: "campaign", icon: <Icon.tag size={15} />, label: "Kampanya önerisi al" },
    { key: "social", icon: <Icon.share size={15} />, label: "Sosyal medya gönderisi" },
    { key: "video", icon: <Icon.video size={15} />, label: "15 sn video senaryosu" },
    { key: "plan", icon: <Icon.calendar size={15} />, label: "28 günlük programı oluştur" },
    { key: "analyse", icon: <Icon.chart size={15} />, label: "Performansımı analiz et" },
  ];
  return (
    <div>
      <DashSectionHead eyebrow="AI Pazarlama" title="Bugün işletmen için ne üretelim?"
        desc="AI yalnızca taslak üretir. Onaylamadan hiçbir içerik yayınlanmaz, ücretli reklam başlamaz ve kampanya koşulu değişmez." />
      <GrowthAssistant d={d} post={post} videos={videos} />
      <GrowthProfileCard d={d} post={post} />
      <Card className="mb-6">
        <Field label="Hedefin"><Input value={goal} onChange={(e) => setGoal(e.target.value)} /></Field>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {actions.map((a) => (
            <Button key={a.key} variant="secondary" className="justify-start" loading={busy === a.key} icon={a.icon}
              onClick={async () => { setBusy(a.key); await post("/api/ai", { action: a.key, goal }, "AI taslağı hazır"); setBusy(null); }}>{a.label}</Button>
          ))}
        </div>
      </Card>
      <Notice tone="info" icon={<Icon.info size={16} />} className="mb-5">
        Sağlayıcı: yerel şablon motoru (harici LLM anahtarı gerekmez). Sosyal medya yayınlama API&apos;si <strong>bağlı değil</strong>; içerikleri kopyalayıp kendi hesaplarında paylaşabilirsin. Video üretimi bağlı değil — senaryo ve sahne planı üretilir.
      </Notice>
      <div className="space-y-4">
        {d.contents.map((c) => (
          <ContentCard key={c.id} c={c} post={post} />
        ))}
        {d.contents.length === 0 ? <EmptyState icon={<Icon.spark size={22} />} title="Henüz AI içeriği yok" desc="Yukarıdaki seçeneklerden biriyle ilk taslağını üret." /> : null}
      </div>
    </div>
  );
}

const PLATFORM_OPTIONS: Array<[string, string]> = [
  ["TRENDYOL_GO", "Trendyol Go"], ["YEMEKSEPETI", "Yemeksepeti"], ["GETIR", "Getir Yemek"],
  ["MIGROS_YEMEK", "Migros Yemek"], ["KENDI_KURYESI", "Kendi kuryem"], ["DIGER", "Diğer"],
];

/** İşletmenin ELLE girdiği büyüme profili: AI kampanya/reklam önerilerinin girdisi (ciro, rakip, platform). */
function GrowthProfileCard({ d, post }: { d: BD; post: (r: string, b: Record<string, unknown>, m: string) => Promise<unknown> }) {
  const g = d.growthProfile;
  const [open, setOpen] = useState(!g);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    monthlyRevenue: g?.monthlyRevenueCents != null ? String(g.monthlyRevenueCents / 100) : "",
    avgBasket: g?.avgBasketCents != null ? String(g.avgBasketCents / 100) : "",
    marginPct: g?.marginPct != null ? String(g.marginPct) : "",
    busyHours: g?.busyHours ?? "",
    quietHours: g?.quietHours ?? "",
    platformDiscountNote: g?.platformDiscountNote ?? "",
    goal: g?.goal ?? "",
  });
  const [platforms, setPlatforms] = useState<string[]>(g?.platforms ?? []);
  type CompForm = { name: string; note: string; address: string; crowd: string; onlineDiscountPct: string; campaigns: string; hasLoc: boolean; items: Array<{ product: string; theirPrice: string; myPrice: string }> };
  const blankComp = (): CompForm => ({ name: "", note: "", address: "", crowd: "", onlineDiscountPct: "", campaigns: "", hasLoc: false, items: [] });
  const [comps, setComps] = useState<CompForm[]>(g?.competitors?.length ? g.competitors.map((c) => ({
    name: c.name, note: c.note, address: c.address, crowd: c.crowd ?? "", onlineDiscountPct: c.onlineDiscountPct == null ? "" : String(c.onlineDiscountPct),
    campaigns: c.campaigns, hasLoc: c.lat != null,
    items: c.items.map((it) => ({ product: it.product, theirPrice: it.theirPrice == null ? "" : String(it.theirPrice), myPrice: it.myPrice == null ? "" : String(it.myPrice) })),
  })) : [blankComp()]);
  type GSug = { id: string; title: string; rationale: string[]; guard: string; fields: Record<string, unknown>; ad: { title: string; body: string; cta: string }; history?: { campaigns: number; rate: number | null } };
  type GRes = { score: number; level: string; confidence: number; factors: Array<{ key: string; label: string; weight: number; score: number | null; note: string }>; stress: string | null; insights: string[] };
  const [sug, setSug] = useState<{ suggestions: GSug[]; warnings: string[]; market: string; resilience: GRes | null } | null>(null);
  const [sBusy, setSBusy] = useState(false);
  const [adOverride, setAdOverride] = useState<Record<string, { title: string; body: string; cta: string }>>({});
  const [polishing, setPolishing] = useState<string | null>(null);
  const toast = useToast();
  async function polish(id: string, ad: { title: string; body: string; cta: string }) {
    setPolishing(id);
    const res = await fetch("/api/business", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "growth_polish_ad", ...ad }) });
    const j = await res.json().catch(() => ({ ok: false }));
    setPolishing(null);
    if (j.ok) { setAdOverride((m) => ({ ...m, [id]: j.ad })); toast.push({ title: "Metin AI ile uyarlandı", desc: "Oranlar ve saatler korunur; gözden geçirip taslak kaydet.", tone: "positive" }); }
    else toast.push({ title: j.error ?? "AI uyarlaması başarısız", tone: "danger" });
  }
  return (
    <Card className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-display text-[1rem] font-bold">Büyüme profilim</p>
          <p className="mt-0.5 text-[0.8rem] text-muted">Bu bilgileri sen girersin; AI kampanya ve reklam önerileri bunlara, konumuna ve çevrendeki işletmelere göre hazırlanır. Yalnızca sen ve yönetici görür.</p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => setOpen(!open)}>{open ? "Kapat" : g ? "Düzenle" : "Doldur"}</Button>
      </div>
      {open ? (
        <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true);
          await post("/api/business", { action: "growth_profile_save", ...f, platforms, competitors: comps.filter((c) => c.name.trim()) }, "Büyüme profili kaydedildi");
          setBusy(false);
        }}>
          <Field label="Aylık ortalama ciro" hint="Yaklaşık değer yeterli."><Input inputMode="decimal" value={f.monthlyRevenue} onChange={(e) => setF({ ...f, monthlyRevenue: e.target.value })} placeholder="Örn. 250000" /></Field>
          <Field label="Ortalama sepet tutarı"><Input inputMode="decimal" value={f.avgBasket} onChange={(e) => setF({ ...f, avgBasket: e.target.value })} placeholder="Örn. 320" /></Field>
          <Field label="Ortalama kâr marjı (%)" hint="İndirim önerileri bu marjın altına düşmez."><Input inputMode="decimal" value={f.marginPct} onChange={(e) => setF({ ...f, marginPct: e.target.value })} placeholder="Örn. 25" /></Field>
          <Field label="Hedefin"><Input value={f.goal} maxLength={200} onChange={(e) => setF({ ...f, goal: e.target.value })} placeholder="Örn. hafta içi öğleyi doldurmak" /></Field>
          <Field label="Yoğun saatler"><Input value={f.busyHours} maxLength={120} onChange={(e) => setF({ ...f, busyHours: e.target.value })} placeholder="Örn. 12:00-14:00, 19:00-21:30" /></Field>
          <Field label="Boş / sakin saatler"><Input value={f.quietHours} maxLength={120} onChange={(e) => setF({ ...f, quietHours: e.target.value })} placeholder="Örn. 15:00-18:00" /></Field>
          <div className="sm:col-span-2">
            <p className="mb-2 text-[0.78rem] font-semibold">Bulunduğun yemek platformları</p>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {PLATFORM_OPTIONS.map(([k, l]) => (
                <Checkbox key={k} checked={platforms.includes(k)} onChange={(v) => setPlatforms(v ? [...platforms, k] : platforms.filter((x) => x !== k))} label={l} />
              ))}
            </div>
          </div>
          <Field label="Platformlarda verdiğin indirim / kampanyalar" className="sm:col-span-2" hint="Örn. “Trendyol Go’da hafta sonu %15, 300 TL üzeri ücretsiz teslimat”. Metni olduğu gibi yaz."><Textarea rows={2} value={f.platformDiscountNote} maxLength={300} onChange={(e) => setF({ ...f, platformDiscountNote: e.target.value })} /></Field>
          <div className="sm:col-span-2">
            <p className="mb-1 text-[0.78rem] font-semibold">Rakip işletmeler <span className="font-normal text-muted">(en fazla 8)</span></p>
            <p className="mb-2 text-[0.76rem] text-muted">Rakibin adresini yazarsan konumu kaydedince otomatik bulunur. Canlı yoğunluğu Google Haritalar’da rakibin sayfasındaki “Şu an ne kadar yoğun” bilgisine bakarak sen seçersin (Google bu veriyi herkese açık vermez). Fiyat, indirim ve kampanyaları rakibin online (platform) sayfasından elle gir.</p>
            <div className="space-y-3">
              {comps.map((c, i) => {
                const up = (patch: Partial<CompForm>) => setComps(comps.map((x, j) => (j === i ? { ...x, ...patch } : x)));
                return (
                  <div key={i} className="rounded-[6px] border border-line p-3">
                    <div className="grid gap-2 sm:grid-cols-[1fr_2fr]">
                      <Input value={c.name} maxLength={80} placeholder="Rakip adı" onChange={(e) => up({ name: e.target.value })} />
                      <Input value={c.address} maxLength={200} placeholder="Rakip adresi (mahalle, sokak, ilçe) — konum otomatik bulunur" onChange={(e) => up({ address: e.target.value })} />
                    </div>
                    <div className="mt-2 grid gap-2 sm:grid-cols-3">
                      <label className="text-[0.74rem] font-semibold">Google Haritalar canlı yoğunluk
                        <Select className="mt-1" value={c.crowd} onChange={(e) => up({ crowd: e.target.value })}>
                          <option value="">Bilinmiyor</option><option value="LOW">Sakin</option><option value="MEDIUM">Orta</option><option value="HIGH">Yoğun</option>
                        </Select>
                      </label>
                      <label className="text-[0.74rem] font-semibold">Online indirim oranı (%)
                        <Input className="mt-1" inputMode="decimal" value={c.onlineDiscountPct} placeholder="Örn. 15" onChange={(e) => up({ onlineDiscountPct: e.target.value })} />
                      </label>
                      <label className="text-[0.74rem] font-semibold">Not
                        <Input className="mt-1" value={c.note} maxLength={200} placeholder="Fiyat seviyesi, güçlü yanı…" onChange={(e) => up({ note: e.target.value })} />
                      </label>
                    </div>
                    <label className="mt-2 block text-[0.74rem] font-semibold">Online kampanya içerikleri
                      <Textarea className="mt-1" rows={2} maxLength={400} value={c.campaigns} placeholder="Örn. “Trendyol Go’da 2. ürün yarım fiyat, 250 TL üzeri ücretsiz teslimat”" onChange={(e) => up({ campaigns: e.target.value })} />
                    </label>
                    <p className="mt-2 text-[0.74rem] font-semibold">Aynı ürün online fiyatları (TL)</p>
                    <div className="mt-1 space-y-1.5">
                      {c.items.map((it, k) => {
                        const upItem = (patch: Partial<CompForm["items"][number]>) => up({ items: c.items.map((y, m) => (m === k ? { ...y, ...patch } : y)) });
                        return (
                          <div key={k} className="grid grid-cols-[2fr_1fr_1fr_auto] gap-2">
                            <Input value={it.product} maxLength={80} placeholder="Ürün (örn. Tavuk döner dürüm)" onChange={(e) => upItem({ product: e.target.value })} />
                            <Input inputMode="decimal" value={it.theirPrice} placeholder="Rakip fiyatı" onChange={(e) => upItem({ theirPrice: e.target.value })} />
                            <Input inputMode="decimal" value={it.myPrice} placeholder="Benim fiyatım" onChange={(e) => upItem({ myPrice: e.target.value })} />
                            <Button type="button" size="sm" variant="ghost" onClick={() => up({ items: c.items.filter((_, m) => m !== k) })}>×</Button>
                          </div>
                        );
                      })}
                      {c.items.length < 6 ? <Button type="button" size="sm" variant="ghost" onClick={() => up({ items: [...c.items, { product: "", theirPrice: "", myPrice: "" }] })}>+ Ürün fiyatı ekle</Button> : null}
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="text-[0.72rem] text-muted">{c.hasLoc ? "Konum kayıtlı" : c.address ? "Konum kaydedince bulunacak" : "Adres girilmedi"}</span>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setComps(comps.length > 1 ? comps.filter((_, j) => j !== i) : [blankComp()])}>Rakibi kaldır</Button>
                    </div>
                  </div>
                );
              })}
              {comps.length < 8 ? <Button type="button" size="sm" variant="secondary" onClick={() => setComps([...comps, blankComp()])}>Rakip ekle</Button> : null}
            </div>
          </div>
          <div className="sm:col-span-2"><Button type="submit" loading={busy}>Profili kaydet</Button></div>
        </form>
      ) : null}
      {g ? (
        <div className="mt-4 border-t border-line-soft pt-4">
          <Button size="sm" loading={sBusy} icon={<Icon.spark size={14} />} onClick={async () => {
            setSBusy(true);
            const res = await fetch("/api/business", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "growth_suggest" }) });
            const j = await res.json().catch(() => ({ ok: false }));
            setSBusy(false);
            if (j.ok) setSug(j as { suggestions: GSug[]; warnings: string[]; market: string; resilience: GRes | null }); else toast.push({ title: j.error ?? "Öneriler hazırlanamadı", tone: "danger" });
          }}>Kampanya ve reklam önerilerini hazırla</Button>
          {sug ? (
            <div className="mt-4 space-y-3">
              {sug.market ? <Notice tone="info" icon={<Icon.info size={16} />}>{sug.market}</Notice> : null}
              {sug.resilience ? (
                <div className="rounded-[6px] border border-line p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-muted">Rekabet dayanma gücü</p>
                      <p className="mt-1 font-display text-[1.6rem] font-bold leading-none tabular">{sug.resilience.confidence < 30 ? <span className="text-[1rem] text-muted">Yetersiz veri</span> : <>{sug.resilience.score}<span className="text-[0.9rem] text-muted">/100</span> <Badge tone={sug.resilience.level === "Güçlü" ? "positive" : sug.resilience.level === "Orta" ? "warning" : "danger"}>{sug.resilience.level}</Badge></>}</p>
                    </div>
                    <p className="text-[0.76rem] text-muted">Veri güveni %{sug.resilience.confidence}{sug.resilience.confidence < 70 ? " — eksik alanları doldurdukça skor kesinleşir" : ""}</p>
                  </div>
                  <ul className="mt-3 space-y-2">
                    {sug.resilience.factors.map((f) => (
                      <li key={f.key}>
                        <div className="flex items-center justify-between text-[0.8rem]"><span className="font-semibold">{f.label} <span className="font-normal text-muted">· ağırlık %{f.weight}</span></span><span className="tabular">{f.score == null ? "veri yok" : f.score}</span></div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-accent" style={{ width: `${f.score ?? 0}%` }} /></div>
                        <p className="mt-0.5 text-[0.74rem] text-muted">{f.note}</p>
                      </li>
                    ))}
                  </ul>
                  {sug.resilience.stress ? <p className="mt-3 rounded-[4px] bg-canvas p-2.5 text-[0.8rem]">{sug.resilience.stress}</p> : null}
                  {sug.resilience.insights.length ? <ul className="mt-3 list-disc space-y-1 pl-5 text-[0.78rem] text-muted">{sug.resilience.insights.map((x) => <li key={x}>{x}</li>)}</ul> : null}
                </div>
              ) : null}
              {sug.warnings.map((w) => <Notice key={w} tone="warning" icon={<Icon.alert size={16} />}>{w}</Notice>)}
              {sug.suggestions.map((s2) => (
                <div key={s2.id} className="rounded-[6px] border border-line p-4">
                  <p className="font-display text-[1rem] font-bold">{s2.title}{s2.history?.rate != null ? <Badge tone="positive" className="ml-2">Geçmiş sonuç %{(s2.history.rate * 100).toFixed(1)}</Badge> : null}</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-[0.82rem] text-muted">{s2.rationale.map((r) => <li key={r}>{r}</li>)}</ul>
                  <p className="mt-2 text-[0.78rem] text-ink-700">{s2.guard}</p>
                  {(() => { const ad = adOverride[s2.id] ?? s2.ad; return (<>
                  <div className="mt-3 rounded-[4px] bg-canvas p-3 text-[0.82rem]">
                    <p className="text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-muted">Reklam metni taslağı{adOverride[s2.id] ? " · AI ile uyarlandı" : ""}</p>
                    <p className="mt-1 font-semibold">{ad.title}</p>
                    <p className="text-muted">{ad.body}</p>
                    <p className="font-semibold text-accent">{ad.cta}</p>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => { sessionStorage.setItem("dv:growth:campaign", JSON.stringify({ fields: s2.fields })); window.location.href = "/panel?s=campaigns"; }}>Kampanya formuna aktar</Button>
                    <Button size="sm" variant="secondary" onClick={() => void post("/api/business", { action: "growth_save_ad", ...ad }, "Reklam metni taslak olarak kaydedildi (AI Pazarlama)")}>Reklam metnini taslak kaydet</Button>
                    <Button size="sm" variant="ghost" icon={<Icon.spark size={14} />} loading={polishing === s2.id} onClick={() => void polish(s2.id, s2.ad)}>AI ile uyarla</Button>
                  </div></>); })()}
                </div>
              ))}
              {sug.suggestions.length === 0 ? <p className="text-[0.82rem] text-muted">Mevcut verilerle öneri çıkmadı; profil alanlarını tamamla.</p> : null}
              <p className="text-[0.74rem] text-muted">Öneriler tahmindir; satış artışı garanti edilmez. Hiçbir kampanya ya da reklam onayın olmadan yayınlanmaz.</p>
            </div>
          ) : null}
        </div>
      ) : null}
      {!open && g ? (
        <p className="mt-3 text-[0.82rem] text-muted">
          {g.monthlyRevenueCents != null ? `Aylık ciro ${money(g.monthlyRevenueCents, "TRY" as Currency, "tr" as Lang)} · ` : ""}
          {g.platforms.length ? `${g.platforms.length} platform · ` : ""}{g.competitors.length ? `${g.competitors.length} rakip` : "rakip girilmedi"}
        </p>
      ) : null}
    </Card>
  );
}

function ContentCard({ c, post }: { c: BD["contents"][number]; post: (r: string, b: Record<string, unknown>, m: string) => Promise<unknown> }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ed, setEd] = useState({ title: c.title, body: c.body, cta: c.cta ?? "" });
  const isAd = String(c.kind).toUpperCase() === "AD";
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="neutral">{c.kind}</Badge>{c.variant ? <Badge tone="accent">Varyant {c.variant}</Badge> : null}
        <span className="text-[0.76rem] text-muted">{c.platform}</span>
        <span className="ml-auto"><StatusBadge status={c.status} /></span>
      </div>
      {editing ? (
        <div className="mt-3 grid gap-3">
          <Field label="Başlık"><Input value={ed.title} maxLength={140} onChange={(e) => setEd({ ...ed, title: e.target.value })} /></Field>
          <Field label="Metin"><Textarea rows={5} value={ed.body} maxLength={1500} onChange={(e) => setEd({ ...ed, body: e.target.value })} /></Field>
          <Field label="CTA (isteğe bağlı)"><Input value={ed.cta} maxLength={80} onChange={(e) => setEd({ ...ed, cta: e.target.value })} /></Field>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" loading={busy} onClick={async () => { setBusy(true); await post("/api/business", { action: "content_update", id: c.id, ...ed }, "Düzenleme kaydedildi"); setBusy(false); }}>Kaydet</Button>
            <Button size="sm" variant="secondary" onClick={() => { setEd({ title: c.title, body: c.body, cta: c.cta ?? "" }); setEditing(false); }}>Vazgeç</Button>
            <Button size="sm" variant="danger" className="ml-auto" icon={<Icon.trash size={14} />}
              onClick={() => { if (window.confirm("Bu içerik (yayındaysa reklamı da) silinecek. Emin misin?")) void post("/api/business", { action: "content_delete", id: c.id }, "Silindi"); }}>Sil</Button>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-2.5 font-display text-[1.02rem] font-bold">{c.title}</p>
          <pre className="mt-2 whitespace-pre-wrap font-sans text-[0.85rem] leading-relaxed text-muted">{c.body}</pre>
          {c.cta ? <p className="mt-2 text-[0.82rem] font-semibold text-accent">CTA: {c.cta}</p> : null}
          {isAd && c.status === "PUBLISHED" ? <p className="mt-2 text-[0.78rem] text-positive">Yayında: ana sayfada ve yönetici reklam listesinde görünür. Site içi reklam abonelik paketine dahildir, ek ücret yok.</p> : null}
          <div className="mt-3.5 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" icon={<Icon.check size={14} />} onClick={() => void post("/api/business", { action: "content_decision", id: c.id, decision: "approve" }, "Onaylandı")}>Onayla</Button>
            <Button size="sm" icon={<Icon.share size={14} />} onClick={() => void post("/api/business", { action: "content_decision", id: c.id, decision: "publish" }, isAd ? "Yayınlandı — reklam ana sayfada" : "Yayınlandı")}>Onayla ve yayınla</Button>
            <Button size="sm" variant="danger" onClick={() => void post("/api/business", { action: "content_decision", id: c.id, decision: "reject" }, "Reddedildi")}>Reddet</Button>
            <Button size="sm" variant="ghost" icon={<Icon.copy size={14} />} onClick={() => navigator.clipboard?.writeText(c.body).catch(() => undefined)}>Metni kopyala</Button>
            <Button size="sm" variant="ghost" icon={<Icon.edit size={14} />} onClick={() => setEditing(true)}>Düzenle</Button>
          </div>
        </>
      )}
    </Card>
  );
}

function GrowthSection({ d, post, lang }: { d: BD; post: (r: string, b: Record<string, unknown>, m: string) => Promise<unknown>; lang: Lang }) {
  const [goal, setGoal] = useState("Bu hafta müşteri sayısını artırmak istiyorum.");
  const [busy, setBusy] = useState(false);
  const days = d.plan?.days ?? [];
  const weeks = [
    { n: 1, title: "Hafta 1 — Analiz et ve planla", range: [1, 7] },
    { n: 2, title: "Hafta 2 — İçerik üret", range: [8, 14] },
    { n: 3, title: "Hafta 3 — Yayınla ve müşteri çek", range: [15, 21] },
    { n: 4, title: "Hafta 4 — Ölç ve optimize et", range: [22, 28] },
  ];
  const done = days.filter((x) => x.done).length;
  return (
    <div>
      <DashSectionHead eyebrow="28 Günlük AI Büyüme Programı" title="28 Günde İşletmeni Dijitalde Büyüt"
        desc="Program görünürlük, içerik, kampanya ve müşteri kazanımını adım adım ilerletir. Gelir veya müşteri garantisi vermez."
        action={<Button loading={busy} icon={<Icon.spark size={15} />} onClick={async () => { setBusy(true); await post("/api/ai", { action: "plan", goal }, "28 günlük program oluşturuldu"); setBusy(false); }}>Programı oluştur / yenile</Button>} />

      <Card className="mb-6"><Field label="Program hedefi"><Input value={goal} onChange={(e) => setGoal(e.target.value)} /></Field>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <div className="min-w-[200px] flex-1"><Progress value={days.length ? (done / days.length) * 100 : 0} /><p className="mt-2 text-[0.8rem] text-muted"><span className="tabular font-semibold text-ink">{done}</span> / {days.length || 28} görev tamamlandı</p></div>
          {days.length ? <Badge tone="positive">{d.plan?.status}</Badge> : <Badge tone="warning">Program henüz oluşturulmadı</Badge>}
        </div>
      </Card>

      {days.length === 0 ? <EmptyState icon={<Icon.calendar size={22} />} title="28 günlük program yok" desc="Programı oluşturduğunda haftalık görevler, teslim edilecekler ve onay akışı burada listelenir." /> : (
        <div className="space-y-6">
          {weeks.map((w) => {
            const items = days.filter((x) => x.day >= w.range[0] && x.day <= w.range[1]);
            const wDone = items.filter((i) => i.done).length;
            return (
              <div key={w.n}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <p className="font-display text-[1.05rem] font-bold text-ink">{w.title}</p>
                  <div className="flex items-center gap-3"><Progress value={items.length ? (wDone / items.length) * 100 : 0} /><span className="tabular text-[0.78rem] text-muted">{wDone}/{items.length}</span></div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {items.map((it) => (
                    <Card key={it.id} className={it.done ? "border-positive/40 bg-positive-soft/25" : ""}>
                      <div className="flex items-start justify-between gap-2">
                        <p className="tabular text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-accent">Gün {String(it.day).padStart(2, "0")}</p>
                        <Checkbox checked={it.done} onChange={() => void post("/api/business", { action: "plan_day_toggle", id: it.id, done: !it.done }, "Görev güncellendi")} label="" />
                      </div>
                      <p className="mt-1.5 font-display text-[0.95rem] font-bold leading-snug">{it.theme}</p>
                      <p className="mt-1.5 text-[0.8rem] leading-relaxed text-muted">{it.task}</p>
                      <div className="mt-3 border-t border-line-soft pt-2.5 text-[0.74rem]">
                        <p className="font-semibold text-ink-700">{it.channel}</p>
                        <p className="mt-1 text-muted">Teslim: {it.day <= 7 ? "Analiz notu" : it.day <= 14 ? "İçerik taslağı" : it.day <= 21 ? "Yayınlanan kampanya" : "Haftalık rapor"}</p>
                        <p className="mt-1 text-muted">Bitiş: {shortDate(new Date(Date.now() + it.day * 86400000), lang)}</p>
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}


/* ------------------------------ QR BÖLÜMÜ ------------------------------ */

function QrSection({ d, lang, post }: { d: BD; lang: Lang; post: (r: string, b: Record<string, unknown>, m: string) => Promise<unknown> }) {
  const toast = useToast();
  const t = makeT(lang);
    const [scanCode, setScanCode] = useState("");
    const [scanResult, setScanResult] = useState<{ ok: boolean; usage?: { id: string; status: string }; campaign?: { title: string; terms: string | null; businessName: string }; problems?: string[]; notice?: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const active = d.campaigns.find((c) => c.status === "PUBLISHED") ?? d.campaigns[0];
    return (
      <div>
        <DashSectionHead eyebrow={t("biz.qr")} title="QR kampanyaları"
          desc="QR'ı mağazanda sergile; okutmaları izle ve uygun kullanımı yetkili personelin onayıyla doğrula." />
        <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
          <Card className="flex flex-col items-center">
            <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Mağaza QR&apos;ı</p>
            <div className="mt-4"><QrPanel value={active ? `QR-${active.code}` : d.biz.slug} caption={active?.code ?? d.biz.slug} scanning size={190} /></div>
            <p className="mt-4 max-w-[34ch] text-center text-[0.82rem] leading-relaxed text-muted">
              Müşteri bu kodu okuttuğunda kampanya koşulları açılır. Okutma kaydı <strong>QR_SCANNED</strong> olarak tutulur; satış anlamına gelmez.
            </p>
            <Button className="mt-4" variant="secondary" size="sm" icon={<Icon.upload size={14} />} onClick={() => toast.push({ title: "QR indirildi", desc: "PDF/PNG dışa aktarımı demo ortamında simüle edildi.", tone: "positive" })}>QR&apos;ı indir</Button>
          </Card>

          <div className="space-y-5">
            <Card>
              <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Okutma simülasyonu</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Input value={scanCode} onChange={(e) => setScanCode(e.target.value)} placeholder="QR-KPA-20 veya kampanya kodu" className="min-w-[220px] flex-1" />
                <Button loading={busy} onClick={async () => {
                  setBusy(true);
                  const res = await fetch("/api/qr", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "scan", code: scanCode }) });
                  setScanResult(await res.json()); setBusy(false);
                }}>Okut</Button>
                {d.qrCodes.slice(0, 2).map((q) => (
                  <Button key={q.code} size="sm" variant="ghost" onClick={() => setScanCode(q.code)}>{q.code}</Button>
                ))}
              </div>
              {scanResult ? (
                <div className="mt-4 space-y-2.5">
                  {scanResult.ok ? (
                    <>
                      <Notice tone="positive" icon={<Icon.check size={16} />} title="QR okutuldu — kayıt QR_SCANNED">
                        {scanResult.campaign?.title} · {scanResult.notice}
                      </Notice>
                      {scanResult.problems?.length ? <Notice tone="warning" icon={<Icon.alert size={16} />}>{scanResult.problems.join(" ")}</Notice> : null}
                    </>
                  ) : <Notice tone="danger" icon={<Icon.alert size={16} />}>{(scanResult as unknown as { error?: string }).error ?? "Okutma başarısız"}</Notice>}
                </div>
              ) : null}
            </Card>

            <Card padded={false}>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
                <p className="font-display text-[1rem] font-bold">QR okutmaları ve doğrulama</p>
                <div className="flex gap-2">
                  <Badge tone="neutral">{d.usages.filter((u) => u.status === "QR_SCANNED").length} okutuldu</Badge>
                  <Badge tone="info">{d.usages.filter((u) => u.status === "SUBMITTED").length} onay bekliyor</Badge>
                  <Badge tone="positive">{d.usages.filter((u) => u.status === "VERIFIED").length} doğrulandı</Badge>
                </div>
              </div>
              <div className="thin-scroll max-h-[430px] overflow-y-auto">
                <Table className="border-0 rounded-none">
                  <thead><tr><Th>Kampanya</Th><Th>Müşteri</Th><Th>Okutulma</Th><Th>Durum</Th><Th right>İşlem</Th></tr></thead>
                  <tbody>
                    {d.usages.slice(0, 18).map((u) => (
                      <tr key={u.id}>
                        <Td strong>{u.campaignTitle}</Td>
                        <Td>{u.customerLabel}</Td>
                        <Td>{u.scannedAt ? shortDate(u.scannedAt, lang) : "—"}</Td>
                        <Td><StatusBadge status={u.status} lang={lang} /></Td>
                        <Td right>
                          {["QR_SCANNED", "SUBMITTED"].includes(u.status) ? (
                            <span className="inline-flex gap-1.5">
                              <Button size="sm" onClick={() => void post("/api/qr", { action: "verify", usageId: u.id, reportedBasketCents: u.reportedBasketCents ?? 50000 }, "Kullanım doğrulandı")}>Doğrula</Button>
                              <Button size="sm" variant="danger" onClick={() => void post("/api/qr", { action: "reject", usageId: u.id, note: "Koşul sağlanmadı" }, "Kayıt reddedildi")}>Reddet</Button>
                            </span>
                          ) : u.status === "VERIFIED" ? (
                            <Button size="sm" variant="ghost" onClick={() => void post("/api/qr", { action: "cancel", usageId: u.id, note: "İptal" }, "Kayıt iptal edildi")}>İptal et</Button>
                          ) : <span className="text-muted-2">—</span>}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            </Card>
          </div>
        </div>
      </div>
    );
}

/* --------------------------- VİDEO / İÇERİK STÜDYOSU --------------------------- */

/** FAZ 11 — private bucket'daki video için imzalı URL ile oynatıcı. */
function SignedVideo({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    getBrowserSupabase()
      .storage.from("business-video")
      .createSignedUrl(path, 3600)
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setFailed(true);
        else setUrl(data.signedUrl);
      })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [path]);
  if (failed) return <p className="mt-2 text-[0.78rem] text-muted">Video bağlantısı alınamadı (yetki veya ağ hatası).</p>;
  if (!url) return <p className="mt-2 text-[0.78rem] text-muted">Oynatıcı hazırlanıyor…</p>;
  return <video src={url} controls preload="metadata" className="mt-2 w-full rounded-[3px] bg-black" />;
}

function StudioSection({ d, post, videos, lang }: { d: BD; post: (r: string, b: Record<string, unknown>, m: string) => Promise<unknown>; videos: StudioVideo[]; lang: Lang }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [generated, setGenerated] = useState<{ title: string; scenes: { at: string; visual: string; caption: string }[] } | null>(null);
  const [focus, setFocus] = useState("");
  const [uploadName, setUploadName] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const uploaded = videos.filter((v) => v.storagePath);

  /** Yüklenen videoyu tarayıcıdan doğrudan private Storage'a gönderir (FAZ 11). */
  async function uploadVideo(file: File) {
    const MAX = 100 * 1024 * 1024;
    const okTypes = ["video/mp4", "video/webm", "video/quicktime"];
    if (!okTypes.includes(file.type)) {
      toast.push({ title: "Geçersiz dosya türü", desc: "Yalnızca MP4, WebM veya MOV yüklenebilir.", tone: "danger" });
      return;
    }
    if (file.size > MAX) {
      toast.push({ title: "Dosya çok büyük", desc: "Video en fazla 100MB olabilir.", tone: "danger" });
      return;
    }
    setUploading(true);
    try {
      const sb = getBrowserSupabase();
      const ext = file.name.includes(".") ? (file.name.split(".").pop() || "mp4").toLowerCase() : "mp4";
      const path = `${d.biz.id}/${crypto.randomUUID()}.${ext}`;
      const { error } = await sb.storage.from("business-video").upload(path, file, { contentType: file.type, upsert: false });
      if (error) {
        toast.push({ title: "Yükleme başarısız", desc: error.message, tone: "danger" });
        return;
      }
      setUploadName(file.name);
      // Kayıt: video_assets (UPLOADED_EDIT) + hizmet talebi; sunucu yolu doğrular.
      await post("/api/business", { action: "video_upload", storagePath: path, title: file.name.slice(0, 120) }, "Video yüklendi — düzenleme talebi oluşturuldu");
    } catch {
      toast.push({ title: "Yükleme başarısız", desc: "Ağ hatası oluştu; tekrar dene.", tone: "danger" });
    } finally {
      setUploading(false);
    }
  }

  /* ---------- FAZ 12D — storyboard sahne görselleri (public bucket + scene_image) ---------- */
  const [sceneBusy, setSceneBusy] = useState<string | null>(null);

  async function uploadSceneImage(videoId: string, idx: number, file: File) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.push({ title: "Geçersiz dosya türü", desc: "Yalnızca JPG, PNG veya WebP yüklenebilir.", tone: "danger" });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.push({ title: "Dosya çok büyük", desc: "Görsel en fazla 5MB olabilir.", tone: "danger" });
      return;
    }
    setSceneBusy(`${videoId}:${idx}`);
    try {
      const sb = getBrowserSupabase();
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = `${d.biz.id}/sahne-${crypto.randomUUID()}.${ext}`;
      const { data, error } = await sb.storage.from("business-media").upload(path, file, { contentType: file.type, upsert: false });
      if (error) {
        toast.push({ title: "Yükleme başarısız", desc: error.message, tone: "danger" });
        return;
      }
      const { data: pub } = sb.storage.from("business-media").getPublicUrl(data.path);
      await post("/api/business", { action: "scene_image", videoId, index: idx, image: pub.publicUrl }, "Sahne görseli eklendi");
    } catch {
      toast.push({ title: "Yükleme başarısız", desc: "Ağ hatası oluştu; tekrar dene.", tone: "danger" });
    } finally {
      setSceneBusy(null);
    }
  }

  async function clearSceneImage(videoId: string, idx: number) {
    setSceneBusy(`${videoId}:${idx}`);
    try {
      await post("/api/business", { action: "scene_image", videoId, index: idx, image: null }, "Sahne görseli kaldırıldı");
    } finally {
      setSceneBusy(null);
    }
  }

  const sceneVideos = videos.filter((v) => v.scenes.length > 0);

  const businessVideos = videos.filter((v) =>
    ["HOW_BUSINESS_CAMPAIGN_WORKS", "HOW_AI_PROGRAM_WORKS", "HOW_TO_READ_ANALYTICS", "HOW_QR_TRACKING_WORKS"].includes(v.topic)
  );
  const active = businessVideos[0] ?? videos[0];

  async function generateStoryboard() {
    setBusy("video");
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "video", focus: focus || undefined }),
    });
    const json = await res.json().catch(() => ({ ok: false }));
    setBusy(null);
    if (json.ok && json.script) {
      setGenerated({
        title: json.script.title,
        scenes: (json.script.scenes ?? []).map((s: { time: string; visual: string; voiceover: string }) => ({
          at: s.time, visual: s.visual, caption: s.voiceover,
        })),
      });
      toast.push({ title: "Storyboard üretildi", desc: "Taslak olarak kaydedildi; onaylamadan yayınlanmaz.", tone: "positive" });
      setTimeout(() => window.location.reload(), 1200);
    } else {
      toast.push({ title: json.error ?? "Storyboard üretilemedi", tone: "danger" });
    }
  }

  return (
    <div>
      <DashSectionHead
        eyebrow="Video ve içerik stüdyosu"
        title="Kısa video, storyboard ve içerik üretimi"
        desc="AI senaryo ve sahne planı üretir; onayınız olmadan hiçbir içerik yayınlanmaz. Gerçek video render servisi bağlı değildir ve bu durum açıkça gösterilir."
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {[
          ["AI video üretimi", "NOT_CONNECTED", "Senaryo + sahne planı üretilir; video dosyası render edilmez."],
          ["Sosyal medya yayını", "NOT_CONNECTED", "Bağlantı doğrulanmadı; manuel paylaşım için dışa aktar."],
          ["Yüklenen video düzenleme", "SERVICE_REQUEST", "Ücretli hizmet talebi olarak kayda alınır."],
        ].map(([t, s, n]) => (
          <Card key={t}>
            <p className="text-[0.72rem] font-bold uppercase tracking-[0.14em] text-muted">{t}</p>
            <p className="mt-2">
              <Badge tone={s === "NOT_CONNECTED" ? "warning" : "info"}>{s === "NOT_CONNECTED" ? "Bağlantı gerekli" : "Hizmet talebi"}</Badge>
            </p>
            <p className="mt-2.5 text-[0.84rem] leading-relaxed text-muted">{n}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        <div className="space-y-6">
          {active ? (
            <VideoModule
              title={active.title}
              durationSec={active.durationSec}
              scenes={active.scenes}
              captions={active.captions}
              lang={lang}
              poster={active.poster ?? undefined}
              steps={active.steps}
              videoSrc={active.videoUrl ?? undefined}
            />
          ) : (
            <EmptyState icon={<Icon.video size={22} />} title="Video anlatımı yok" />
          )}

          {generated ? (
            <Card className="border-accent/40">
              <p className="text-[0.72rem] font-bold uppercase tracking-[0.14em] text-accent">AI tarafından üretildi · taslak</p>
              <p className="mt-2 font-display text-[1.08rem] font-bold">{generated.title}</p>
              <ol className="mt-3 space-y-2.5">
                {generated.scenes.map((s, i) => (
                  <li key={i} className="border-l-4 border-line pl-3">
                    <p className="tabular text-[0.74rem] font-semibold text-muted">{s.at}</p>
                    <p className="text-[0.88rem] font-medium text-ink">{s.visual}</p>
                    <p className="mt-0.5 text-[0.82rem] text-muted">Seslendirme: {s.caption}</p>
                  </li>
                ))}
              </ol>
              <p className="mt-3 text-[0.78rem] leading-relaxed text-muted">
                Bu bir senaryo ve sahne planıdır; üretilmiş bir video dosyası değildir. Render servisi bağlandığında
                durum <span className="tabular">QUEUED → RENDERED</span> olarak güncellenir.
              </p>
            </Card>
          ) : null}

          <Card>
            <p className="font-display text-[1rem] font-bold">Yeni storyboard üret</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Input value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="Odak: örn. akşam saatleri kampanyası" className="min-w-[220px] flex-1" />
              <Button loading={busy === "video"} onClick={() => void generateStoryboard()} icon={<Icon.spark size={15} />}>
                AI ile üret
              </Button>
            </div>
            <p className="mt-2.5 text-[0.78rem] text-muted">
              Çıktı taslak olarak kaydedilir; onay akışı AI Pazarlama bölümündedir.
            </p>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <p className="font-display text-[1rem] font-bold">Yüklenen videoyu düzenle</p>
            <p className="mt-2 text-[0.86rem] leading-relaxed text-muted">
              Kendi videonu yükle; DampingVar ekibi kesim, altyazı ve marka uyumu düzenlemesini ücretli hizmet olarak
              yapar. Dosyan güvenli biçimde Supabase Storage&apos;a yüklenir (en fazla 100MB); kayıt düzenleme talebi
              olarak kaydedilir.
            </p>
            <label className={`mt-4 flex items-center justify-center gap-2 border-2 border-dashed bg-canvas px-4 py-6 text-[0.86rem] ${uploading ? "cursor-wait border-line text-muted" : "cursor-pointer border-line text-muted hover:border-accent hover:text-accent"}`}>
              <Icon.upload size={16} />
              {uploading ? "Yükleniyor…" : (uploadName ?? "Video dosyası seç (MP4, WebM veya MOV — en fazla 100MB)")}
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                className="sr-only"
                disabled={uploading}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void uploadVideo(f);
                }}
              />
            </label>
            <Button
              className="mt-4 w-full"
              variant="secondary"
              loading={busy === "request"}
              onClick={async () => {
                setBusy("request");
                await post("/api/business", {
                  action: "video_request",
                  fileName: uploadName ?? "belirtilmedi",
                  note: focus || "Video düzenleme hizmeti talebi",
                }, "Hizmet talebi kaydedildi");
                setBusy(null);
              }}
            >
              Düzenleme hizmeti talep et
            </Button>
          </Card>

          {uploaded.length > 0 ? (
            <Card padded={false}>
              <p className="border-b-2 border-line px-4 py-3 font-display text-[1rem] font-bold">Yüklenen videolar</p>
              <ul className="divide-y-2 divide-line-soft">
                {uploaded.map((v) => (
                  <li key={v.id} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[0.86rem] font-semibold text-ink">{v.title}</p>
                        <p className="mt-0.5 text-[0.74rem] text-muted">Özel bucket · yalnızca izin verilen hesaplarda oynatılır</p>
                      </div>
                      <StatusBadge status={v.status} lang={lang} />
                    </div>
                    <SignedVideo path={v.storagePath!} />
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          {/* FAZ 12D — storyboard sahne görselleri */}
          {sceneVideos.length > 0 ? (
            <Card padded={false}>
              <p className="border-b-2 border-line px-4 py-3 font-display text-[1rem] font-bold">Storyboard sahne görselleri</p>
              <p className="border-b-2 border-line-soft px-4 py-3 text-[0.8rem] leading-relaxed text-muted">
                Her sahneye kendi görselini yükle; oynatıcıda &quot;Storyboard · sahne X/Y&quot; ekranında arka plan olarak görünür. JPG, PNG veya WebP — en fazla 5MB.
              </p>
              {sceneVideos.map((v) => (
                <div key={v.id} className="border-b-2 border-line-soft px-4 py-3 last:border-b-0">
                  <p className="text-[0.86rem] font-semibold text-ink">{v.title}</p>
                  <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {v.scenes.slice(0, 16).map((s, i) => {
                      const key = `${v.id}:${i}`;
                      return (
                        <div key={i} className="flex items-start gap-3 rounded-[4px] border border-line p-2">
                          <div className="h-14 w-20 shrink-0 overflow-hidden rounded-[3px] border border-line bg-canvas">
                            {s.image ? <img src={s.image} alt="" loading="lazy" className="h-full w-full object-cover" /> : (
                              <span className="flex h-full items-center justify-center text-[0.7rem] text-muted">görsel yok</span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[0.7rem] font-bold uppercase tracking-[0.1em] text-muted">Sahne {i + 1}/{v.scenes.length}</p>
                            <p className="truncate text-[0.76rem] text-ink-700" title={s.visual}>{s.visual}</p>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              <label className={`inline-flex cursor-pointer items-center gap-1 border border-line px-2 py-1 text-[0.7rem] font-medium ${sceneBusy ? "cursor-wait text-muted" : "text-ink-700 hover:border-accent hover:text-accent"}`}>
                                {sceneBusy === key ? "Yükleniyor…" : s.image ? "Değiştir" : "Görsel yükle"}
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  className="sr-only"
                                  disabled={sceneBusy !== null}
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = "";
                                    if (file) void uploadSceneImage(v.id, i, file);
                                  }}
                                />
                              </label>
                              {s.image ? (
                                <button
                                  type="button"
                                  disabled={sceneBusy !== null}
                                  className="border border-line px-2 py-1 text-[0.7rem] font-medium text-danger hover:border-danger disabled:opacity-50"
                                  onClick={() => void clearSceneImage(v.id, i)}
                                >
                                  Kaldır
                                </button>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </Card>
          ) : null}

          <Card padded={false}>
            <p className="border-b-2 border-line px-4 py-3 font-display text-[1rem] font-bold">Üretilen içerikler</p>
            <ul className="divide-y-2 divide-line-soft">
              {d.contents.slice(0, 8).map((c) => (
                <li key={c.id} className="flex items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[0.86rem] font-semibold text-ink">{c.title}</p>
                    <p className="mt-0.5 text-[0.74rem] text-muted">{c.kind}{c.platform ? ` · ${c.platform}` : ""}</p>
                  </div>
                  <StatusBadge status={c.status} lang={lang} />
                </li>
              ))}
              {d.contents.length === 0 ? <li className="px-4 py-6 text-[0.86rem] text-muted">Henüz içerik üretilmedi.</li> : null}
            </ul>
            <div className="border-t-2 border-line px-4 py-3">
              <Button href="/panel?s=ai" size="sm" variant="ghost" iconRight={<Icon.arrowRight size={14} />}>
                AI Pazarlama onay akışına git
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

/* ------------------- ANALİTİK (tarih + kampanya filtreli) ------------------- */

function AnalyticsSection({ d, lang, range }: { d: BD; lang: Lang; range: number }) {
  const [campaignId, setCampaignId] = useState("ALL");
  const m = d.metrics;
  const camp = d.campaigns.find((c) => c.id === campaignId);

  const localFunnel = camp
    ? [
        { label: "Kampanya gösterimi", value: camp.views, measured: true },
        { label: "Kampanya tıklaması", value: camp.clicks, measured: true },
        { label: "İşletme sayfası ziyareti", value: m.pageVisits, measured: true, note: "İşletme bazlı ölçülür; kampanya kırılımı yoktur." },
        { label: "QR okutma", value: camp.scans, measured: true, note: "Okutma satış kanıtı değildir." },
        { label: "Doğrulanmış kampanya kullanımı", value: camp.verifiedCount, measured: true, note: "İşletme yetkilisinin onayıyla." },
      ]
    : [
        { label: "Kampanya gösterimi", value: m.impressions, measured: true },
        { label: "Kampanya tıklaması", value: m.clicks, measured: true },
        { label: "İşletme sayfası ziyareti", value: m.pageVisits, measured: true },
        { label: "QR okutma", value: m.qrScans, measured: true, note: "Okutma satış kanıtı değildir." },
        { label: "Doğrulanmış kampanya kullanımı", value: m.verifiedUsage, measured: true, note: "İşletme yetkilisinin onayıyla." },
      ];

  const labels = m.views14.map((_, i) => `${i + 1}`);

  return (
    <div>
      <DashSectionHead
        eyebrow="Analitik"
        title="Dönüşüm hunileri ve eğilimler"
        desc="Yalnızca ölçülen olaylar gösterilir. Tıklama veya QR okutmadan doğrulanmış satış çıkarılmaz; tahmini değerler ayrıca işaretlenir."
        action={<Badge tone="warning">Demo verisi · son {range} gün</Badge>}
      />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <span className="text-[0.74rem] font-bold uppercase tracking-[0.12em] text-muted">Tarih aralığı</span>
        {[7, 14, 30].map((r) => (
          <Button key={r} size="sm" href={`/panel?s=analytics&gun=${r}`} variant={range === r ? "primary" : "secondary"}>
            Son {r} gün
          </Button>
        ))}
        <span className="mx-1 hidden h-5 w-px bg-line sm:block" />
        <span className="text-[0.74rem] font-bold uppercase tracking-[0.12em] text-muted">Kampanya</span>
        <div className="min-w-[220px] flex-1">
          <Select value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
            <option value="ALL">Tüm kampanyalar</option>
            {d.campaigns.map((c) => (
              <option key={c.id} value={c.id}>{c.title}</option>
            ))}
          </Select>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Yerel kampanya hunisi</p>
            {camp ? <Badge tone="accent">{camp.title}</Badge> : <Badge tone="neutral">tümü</Badge>}
          </div>
          <Funnel steps={localFunnel} formatValue={(v) => num(v, lang)} />
          <p className="mt-4 border-t-2 border-dashed border-line pt-3 text-[0.78rem] leading-relaxed text-muted">
            Her aşama ayrı bir olaydır. Görüntüleme ile tıklama arasındaki ilişki nedensellik iddiası değildir.
          </p>
        </Card>

        <Card>
          <p className="mb-4 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">AI pazarlama hunisi</p>
          <Funnel
            steps={[
              { label: "İçerik üretildi", value: m.contentCreated, measured: true },
              { label: "İşletme onayladı", value: m.contentApproved, measured: true, note: "Onaysız içerik yayınlanmaz." },
              { label: "DampingVar'da yayınlandı", value: m.contentPublished, measured: true },
              { label: "Etkileşim ölçüldü (tıklama)", value: m.clicks, measured: true },
              { label: "Performans incelendi", value: m.verifiedUsage, measured: true, note: "Doğrulanmış kullanım üzerinden." },
              { label: "Reddedilen içerik", value: m.contentRejected, measured: true },
            ]}
            formatValue={(v) => num(v, lang)}
          />
          <p className="mt-4 text-[0.78rem] leading-relaxed text-muted">
            Sosyal medya yayını bağlı olmadığı için “yayınlandı” yalnızca DampingVar içi yayını ifade eder.
          </p>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <p className="mb-4 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">
            Son {range} gün · görüntüleme / tıklama / QR okutma
          </p>
          <AreaLine
            labels={labels}
            series={[
              { name: "Görüntüleme", data: m.views14, color: "#ff8a5c" },
              { name: "Tıklama", data: m.clicks14, color: "#d6362b" },
              { name: "QR okutma", data: m.series14, color: "#1f6f4a" },
            ]}
          />
        </Card>

        <Card>
          <p className="mb-4 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Organik ↔ ücretli ayrımı</p>
          <HBars
            rows={[
              { label: "Organik kampanya görüntüleme", value: m.campaignViews, sub: "Listeleme ve arama sonuçları" },
              { label: "Ücretli yerleşim gösterimi", value: d.ads.reduce((a, x) => a + x.impressions, 0), sub: "Reklam alanlarında ölçülen" },
              { label: "Ücretli yerleşim tıklaması", value: d.ads.reduce((a, x) => a + x.clicks, 0), sub: "Reklam kaynaklı çıkışlar" },
            ]}
          />
          <Notice tone="info" icon={<Icon.info size={16} />} className="mt-4">
            Ücretli yerleşim performansı yalnızca ölçülen gösterim/tıklama üzerinden raporlanır. Bir reklamın gelir
            ürettiği, doğrulanmış bir kaynak olmadan iddia edilmez.
          </Notice>
        </Card>
      </div>

      <div className="mt-6">
        <Card padded={false}>
          <p className="border-b-2 border-line px-5 py-3.5 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">
            Kampanya bazlı karşılaştırma
          </p>
          <Table className="rounded-none border-0">
            <thead>
              <tr><Th>Kampanya</Th><Th right>Gösterim</Th><Th right>Tıklama</Th><Th right>QR okutma</Th><Th right>Doğrulanmış</Th><Th right>Dönüşüm</Th></tr>
            </thead>
            <tbody>
              {d.campaigns.map((c) => (
                <tr key={c.id}>
                  <Td strong>{c.title}</Td>
                  <Td right>{num(c.views, lang)}</Td>
                  <Td right>{num(c.clicks, lang)}</Td>
                  <Td right>{num(c.scans, lang)}</Td>
                  <Td right>{num(c.verifiedCount, lang)}</Td>
                  <Td right><span className="tabular">{pct(c.clicks ? c.verifiedCount / c.clicks : 0, 1)}</span></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      </div>
    </div>
  );
}
