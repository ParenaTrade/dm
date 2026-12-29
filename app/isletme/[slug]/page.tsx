import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { currentUser } from "@/lib/session";
import { getLocale } from "@/lib/locale";
import { PublicShell, type SessionLite } from "@/components/Shell";
import { Badge, Button, Card, Notice, SectionHead } from "@/components/ds";
import { Icon } from "@/components/icons";
import { CampaignCardView } from "@/components/discovery";
import LiveSupport from "@/components/LiveSupport";
import { findSite } from "@/lib/site";
import { ensureSeeded, getBusinessBySlug, getSiteMedia, trackEvent } from "@/lib/queries";
import { DEFAULT_COVER } from "@/lib/siteMedia";
import { businessZone, DAY_NAMES, isOpenNow, todayHours } from "@/lib/money";
import { externalUrl, locationChain } from "@/lib/businessFilter";

export const dynamic = "force-dynamic";
type P = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { slug } = await params;
  const d = await getBusinessBySlug(slug);
  if (!d) return { title: "İşletme bulunamadı" };
  const b = d.biz;
  const title = `${b.name} — ${b.district} ${b.subCategory ?? b.category} · Dijital Vitrin`;
  return {
    title,
    description: `${b.name}, ${b.district} ${b.city}. ${b.description ?? ""} Aktif kampanyalar, çalışma saatleri, galeri ve müşteri yorumları.`,
    keywords: [`${b.district} ${b.category}`, `${b.district} kampanya`, `${b.district} indirim`, b.name],
    alternates: { canonical: `/isletme/${b.slug}` },
  };
}

/**
 * İşletme profil sayfası = DampingVar üzerindeki DİJİTAL VİTRİN.
 * Tanıtım bilgileri, galeri, sosyal medya, resmi web sitesi, yorumlar ve aktif kampanyalar gösterilir.
 * SİPARİŞ MODÜLÜ YOKTUR: MenuCart, sepet, sipariş popup'ı, sipariş butonu ve sesli sipariş asistanı kaldırılmıştır.
 * Sipariş yalnızca işletmenin kendi web sitesinde (/site/[key] veya kendi alan adı) gerçekleşir.
 */
export default async function BusinessPage({ params }: P) {
  await ensureSeeded();
  const fallbackCover = (await getSiteMedia())["home.cover.fallback"]?.url ?? DEFAULT_COVER;
  const { slug } = await params;
  const d = await getBusinessBySlug(slug);
  if (!d) notFound();
  const [user, locale] = await Promise.all([currentUser(), getLocale()]);
  await trackEvent("business_view", { businessId: d.biz.id, userId: user?.id ?? null, meta: { slug } });

  const site = await findSite(d.biz.id);
  const siteUrl = site?.published ? (site.domain ? `https://${site.domain}` : `/site/${site.business_id}`) : null;
  const b = d.biz;
  const tz = businessZone(b.country);
  const hasHours = d.hours.length > 0;
  const open = hasHours ? isOpenNow(d.hours, new Date(), tz) : null;
  const today = todayHours(d.hours, new Date(), tz);
  const session: SessionLite = user
    ? { id: user.id, name: user.name, email: user.email, role: user.role, businessId: user.businessId, referralCode: user.referralCode }
    : null;

  const nowMs = Date.now();
  const activeCampaigns = d.campaigns.filter(
    (c) =>
      (!c.startsAt || new Date(c.startsAt).getTime() <= nowMs) &&
      (!c.endsAt || new Date(c.endsAt).getTime() >= nowMs),
  );

  const chain = locationChain(b) || [b.district, b.city].filter(Boolean).join(", ");
  const webUrl = externalUrl(b.website);
  const instaUrl = b.instagram ? `https://instagram.com/${b.instagram.replace(/^@/, "")}` : null;
  const waUrl = b.whatsapp ? `https://wa.me/${b.whatsapp.replace(/[^\d]/g, "")}` : null;
  const mapUrl = `https://maps.google.com/?q=${encodeURIComponent(`${b.name} ${b.address}`)}`;
  const isOwner = Boolean(
    user && (user.role === "ADMIN" || (user.role === "BUSINESS" && user.businessId === b.id)),
  );
  const logoMark = (b.logoText ?? "").trim() || b.name.slice(0, 2).toLocaleUpperCase("tr-TR");

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: b.name,
    description: b.description,
    image: b.coverImage,
    telephone: b.phone,
    address: {
      "@type": "PostalAddress",
      streetAddress: b.address,
      addressLocality: b.district,
      addressRegion: b.city,
      addressCountry: b.country,
    },
    aggregateRating: b.reviewCount ? { "@type": "AggregateRating", ratingValue: b.rating, reviewCount: b.reviewCount } : undefined,
  };

  return (
    <PublicShell user={session} lang={locale.lang} currency={locale.currency} country={locale.country}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* ------------------------------ KAPAK + KİMLİK ------------------------------ */}
      <section className="relative border-b border-line">
        <div className="relative h-[300px] w-full overflow-hidden sm:h-[380px]">
          <img src={b.coverImage || fallbackCover} alt={b.name} className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/45 to-transparent" />
          <div className="absolute inset-x-0 bottom-0">
            <div className="mx-auto max-w-[1280px] px-4 pb-7 sm:px-6">
              <div className="flex items-end gap-4">
                <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-[4px] border-2 border-white bg-surface font-display text-[0.92rem] font-extrabold uppercase text-ink shadow-lg sm:h-20 sm:w-20">
                  {logoMark}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="positive">{b.verified ? "Doğrulanmış işletme" : "İşletme"}</Badge>
                    <Badge tone="neutral">{b.subCategory ?? b.category}</Badge>
                    {open === true ? <Badge tone="positive">Şimdi açık</Badge> : open === false ? <Badge tone="neutral">Kapalı</Badge> : null}
                    {b.featured ? <Badge tone="accent">Öne çıkan</Badge> : null}
                  </div>
                  <h1 className="mt-3 max-w-[24ch] font-display text-[clamp(1.9rem,5.2vw,3.4rem)] font-extrabold leading-[1.0] tracking-[-0.035em] text-white">
                    {b.name}
                  </h1>
                </div>
              </div>
              <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.92rem] text-white/80">
                <span className="inline-flex items-center gap-1.5">
                  <Icon.pin size={15} className="text-accent" />
                  {chain}
                </span>
                <span>
                  {b.reviewCount ? `★ ${b.rating.toFixed(1)} (${b.reviewCount} değerlendirme)` : "Henüz değerlendirme yok"}
                </span>
                {today ? (
                  <span className="tabular">Bugün {today.closed ? "kapalı" : `${today.opensAt}–${today.closesAt}`}</span>
                ) : null}
              </p>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-[1.55fr_1fr]">
          <div>
            {/* --------------------------- AKTİF KAMPANYALAR --------------------------- */}
            <SectionHead
              eyebrow="Aktif kampanyalar"
              title="Bu işletmenin güncel kampanyaları"
              desc="Koşullar, minimum sepet ve geçerlilik bilgileri kampanya kartlarında yer alır. İndirim, koşullar sağlandığında işletme tarafından uygulanır. DampingVar ödeme almaz."
            />
            {activeCampaigns.length ? (
              <div className="grid gap-5 sm:grid-cols-2">
                {activeCampaigns.map((c) => (
                  <CampaignCardView key={c.id} c={c} lang={locale.lang} />
                ))}
              </div>
            ) : (
              <Notice tone="neutral">Şu an aktif kampanya yok.</Notice>
            )}

            {/* ------------------------- HAKKINDA / HİKÂYE ------------------------ */}
            {b.description ? (
              <div className="mt-12">
                <SectionHead eyebrow="İşletme hakkında" title={`${b.name} kimdir?`} />
                <p className="max-w-[86ch] whitespace-pre-line text-[0.94rem] leading-relaxed text-ink-700">{b.description}</p>
              </div>
            ) : null}

            {b.story ? (
              <div className="mt-10 rounded-[4px] border border-line bg-surface p-5">
                <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-accent">İşletme hikâyesi</p>
                <p className="mt-2.5 max-w-[86ch] whitespace-pre-line text-[0.92rem] leading-relaxed text-muted">{b.story}</p>
              </div>
            ) : null}

            {/* ------------------------------ GALERİ ----------------------------- */}
            {d.media.length ? (
              <div className="mt-12">
                <SectionHead eyebrow="Galeri" title="Görsel ve video galerisi" />
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {d.media.map((mm) => (
                    <figure key={mm.id} className="group relative aspect-[4/3] overflow-hidden rounded-[4px] border border-line bg-ink">
                      {mm.kind === "VIDEO" && mm.url ? (
                        <video controls preload="metadata" src={mm.url} className="h-full w-full object-cover">
                          {mm.caption ?? b.name}
                        </video>
                      ) : (
                        <img
                          src={mm.url || fallbackCover}
                          alt={mm.caption ?? b.name}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      )}
                      {mm.caption ? (
                        <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/85 to-transparent px-3 py-2 text-[0.76rem] text-white">
                          {mm.caption}
                        </figcaption>
                      ) : null}
                    </figure>
                  ))}
                </div>
              </div>
            ) : null}

            {/* -------------------------- MÜŞTERİ YORUMLARI ------------------------ */}
            <div className="mt-12">
              <SectionHead eyebrow="Müşteri değerlendirmeleri" title={`${b.reviewCount} değerlendirme`} />
              {d.reviews.length ? (
                <div className="space-y-4">
                  {d.reviews.map((r) => (
                    <Card key={r.id}>
                      <div className="flex items-center justify-between gap-3">
                        <p className="font-display text-[0.98rem] font-bold">{r.authorName}</p>
                        <span className="tabular text-[0.82rem] text-accent">★ {r.rating}.0</span>
                      </div>
                      {r.comment ? <p className="mt-2 text-[0.9rem] leading-relaxed text-muted">{r.comment}</p> : null}
                    </Card>
                  ))}
                </div>
              ) : (
                <Notice tone="neutral">Bu işletme için henüz yazılı değerlendirme yok.</Notice>
              )}
            </div>

            <div className="mt-10 rounded-[4px] border border-line bg-surface p-5">
              <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-accent">
                {b.district} rehberi
              </p>
              <p className="mt-2.5 max-w-[86ch] text-[0.9rem] leading-relaxed text-muted">
                <strong className="text-ink">{b.name}</strong>, {chain} bölgesinde {b.subCategory ?? b.category} arayan
                müşteriler için DampingVar&apos;da listelenir. Güncel kampanyaları bu sayfadan inceleyebilir,
                işletmenin kendi web sitesi üzerinden alışverişini tamamlayabilirsin.
              </p>
            </div>
          </div>

          {/* --------------------------------- ASIDE --------------------------------- */}
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <Card>
              <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">İletişim ve konum</p>
              <p className="mt-2 flex items-start gap-1.5 text-[0.92rem] leading-relaxed text-ink-700">
                <Icon.pin size={15} className="mt-0.5 shrink-0 text-accent" />
                <span>{b.address}</span>
              </p>
              <div className="mt-4 grid gap-2">
                {b.phone ? (
                  <Button href={`tel:${b.phone}`} icon={<Icon.store size={15} />}>
                    Ara · {b.phone}
                  </Button>
                ) : null}
                {waUrl ? (
                  <Button href={waUrl} variant="secondary" icon={<Icon.share size={15} />}>
                    WhatsApp
                  </Button>
                ) : null}
                <Button href={mapUrl} variant="secondary" icon={<Icon.pin size={15} />}>
                  Yol tarifi
                </Button>
                {webUrl ? (
                  <Button href={webUrl} variant="primary" icon={<Icon.external size={15} />}>
                    Resmi web sitesi
                  </Button>
                ) : null}
                {siteUrl ? (
                  <Button href={siteUrl} variant={webUrl ? "secondary" : "primary"} icon={<Icon.globe size={15} />}>
                    Dijital vitrin sitesi
                  </Button>
                ) : null}
              </div>

              {hasHours ? (
                <div className="mt-5 border-t border-line-soft pt-4">
                  <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Çalışma saatleri</p>
                  <ul className="mt-2 space-y-1.5">
                    {d.hours.map((h) => (
                      <li
                        key={h.id}
                        className={`flex items-center justify-between text-[0.84rem] ${
                          h.dayOfWeek === today?.dayOfWeek ? "font-semibold text-accent" : "text-muted"
                        }`}
                      >
                        <span>{DAY_NAMES.tr[h.dayOfWeek]}</span>
                        <span className="tabular">{h.closed ? "Kapalı" : `${h.opensAt}–${h.closesAt}`}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {webUrl || instaUrl || b.instagram ? (
                <div className="mt-5 border-t border-line-soft pt-4">
                  <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">Sosyal medya ve web</p>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-[0.84rem]">
                    {webUrl ? (
                      <a href={webUrl} target="_blank" rel="noopener noreferrer" className="link-sweep inline-flex items-center gap-1 text-accent">
                        <Icon.external size={13} /> {b.website}
                      </a>
                    ) : null}
                    {instaUrl ? (
                      <a href={instaUrl} target="_blank" rel="noopener noreferrer" className="link-sweep inline-flex items-center gap-1 text-accent">
                        <Icon.share size={13} /> @{b.instagram?.replace(/^@/, "")}
                      </a>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </Card>

            {isOwner ? (
              <Card className="mt-5">
                <p className="font-display text-[1rem] font-bold">Bu işletme senin mi?</p>
                <p className="mt-1.5 text-[0.85rem] leading-relaxed text-muted">
                  İşletme bilgilerini güncelle, kampanyalarını yönet, QR ile mağaza trafiğini ölç ve gelen talepleri yanıtla.
                </p>
                <Button href="/panel" variant="secondary" size="sm" className="mt-4" icon={<Icon.chart size={14} />}>
                  İşletme Paneli
                </Button>
              </Card>
            ) : null}

            <LiveSupport businessId={b.id} />
          </aside>
        </div>
      </div>
    </PublicShell>
  );
}
