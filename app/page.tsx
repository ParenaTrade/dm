import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { getLocale } from "@/lib/locale";
import { PublicShell, type SessionLite } from "@/components/Shell";
import { Button, Reveal, SectionHead } from "@/components/ds";
import { Icon } from "@/components/icons";
import HomeSearch from "@/components/HomeSearch";
import NearbyBusinesses from "@/components/NearbyBusinesses";
import PopularBusinesses from "@/components/PopularBusinesses";
import HowItWorks from "@/components/HowItWorks";
import { HeroBackdrop } from "@/components/SiteMedia";
import {
  ensureSeeded,
  getSiteMedia,
  listAllBusinessHours,
  listBusinesses,
  listCategories,
  listPopularBusinesses,
} from "@/lib/queries";
import { DEFAULT_COVER } from "@/lib/siteMedia";
import { makeT } from "@/lib/i18n";
import { num } from "@/lib/money";
import { MODE_PARAM, legacyModeRedirectPath } from "@/lib/viewMode";
import type { BusinessLocation } from "@/lib/businessFilter";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;

/** Eski `?mod=isletme` bağlantıları müşteri görünümüne döner; diğer parametreler korunur. */
function legacyRedirect(sp: SP): string | null {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    const first = Array.isArray(v) ? v[0] : v;
    if (typeof first === "string") p.set(k, first);
  }
  return legacyModeRedirectPath(p);
}

/**
 * Anasayfa — yalnızca müşteri deneyimi.
 * Herkes (misafir, müşteri, işletme, yönetici) aynı müşteri görünümünü görür; rol modu değiştirmez.
 * Bölümler: Hero + arama → Yakınındaki İşletmeler → Popüler İşletmeler ve Markalar →
 * Kategoriler → Nasıl Çalışır. Kampanya listesi, online fırsatlar ve işletme operasyon içerikleri YOKTUR.
 */
export default async function HomePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const legacyTarget = legacyRedirect(sp);
  if (legacyTarget) redirect(legacyTarget);

  await ensureSeeded();
  const [user, locale, media] = await Promise.all([currentUser(), getLocale(), getSiteMedia()]);
  const fallbackCover = media["home.cover.fallback"]?.url ?? DEFAULT_COVER;
  const t = makeT(locale.lang);

  const [businesses, categories, popular, hoursByBusiness] = await Promise.all([
    listBusinesses(),
    listCategories(),
    listPopularBusinesses(8),
    listAllBusinessHours(),
  ]);

  const session: SessionLite = user
    ? { id: user.id, name: user.name, email: user.email, role: user.role, businessId: user.businessId, referralCode: user.referralCode }
    : null;

  const locations: BusinessLocation[] = businesses.map((b) => ({
    id: b.id,
    slug: b.slug,
    name: b.name,
    category: b.category,
    subCategory: b.subCategory,
    country: b.country,
    city: b.city,
    district: b.district,
    quarter: b.quarter,
    neighborhood: b.neighborhood,
    lat: b.lat,
    lng: b.lng,
    rating: b.rating,
    reviewCount: b.reviewCount,
    verified: b.verified,
    featured: b.featured,
  }));

  const nearby = businesses.map((b) => ({
    ...locations.find((l) => l.id === b.id)!,
    description: b.description,
    logoText: b.logoText,
    coverImage: b.coverImage,
    website: b.website,
  }));

  const districtCount = new Set(businesses.map((b) => `${b.city}|${b.district}`)).size;

  return (
    <PublicShell user={session} lang={locale.lang} currency={locale.currency} country={locale.country}>
      {/* ------------------------------- HERO ------------------------------- */}
      <section className="relative overflow-hidden border-b border-line bg-ink text-white">
        <HeroBackdrop media={media} imageKey="home.hero.customer" />
        <div className="grain absolute inset-0" />
        <div className="hero-grid absolute inset-0" />
        <div className="relative mx-auto max-w-[1280px] px-4 py-14 sm:px-6 lg:py-20">
          <div className="max-w-[900px]">
            <Reveal>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-surface/5 px-3 py-1.5 text-[0.74rem] font-semibold text-white/80">
                <span className="pulse-ring h-1.5 w-1.5 rounded-full bg-accent" />
                {t("home.hero.eyebrow")}
              </span>
            </Reveal>

            <h1 className="mt-6 font-display text-[clamp(2.4rem,6.2vw,4.4rem)] font-extrabold leading-[1.0] tracking-[-0.04em]">
              <span className="line-mask">
                <span style={{ animationDelay: "40ms" }}>{t("home.hero.title")}</span>
              </span>
            </h1>

            <Reveal delay={140}>
              <p className="mt-5 max-w-[56ch] text-[1.02rem] leading-relaxed text-white/70">{t("home.hero.sub")}</p>
            </Reveal>

            <Reveal delay={220}>
              <div id="kesfet" className="mt-8 scroll-mt-28">
                <HomeSearch
                  placeholder={t("hero.search")}
                  businesses={locations}
                  categories={categories.map((c) => c.category)}
                  lang={locale.lang}
                />
              </div>
            </Reveal>

            <Reveal delay={300}>
              <dl className="mt-10 grid max-w-xl grid-cols-3 gap-px overflow-hidden rounded-[4px] border border-white/15 bg-surface/10">
                {[
                  [num(businesses.length, locale.lang), "işletme"],
                  [num(categories.length, locale.lang), "kategori"],
                  [num(districtCount, locale.lang), "ilçe"],
                ].map(([v, l]) => (
                  <div key={l} className="bg-ink px-4 py-4">
                    <dt className="tabular text-[1.5rem] font-semibold leading-none">{v}</dt>
                    <dd className="mt-1.5 text-[0.72rem] uppercase tracking-[0.12em] text-white/50">{l}</dd>
                  </div>
                ))}
              </dl>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ---------------------- YAKININDAKİ İŞLETMELER ---------------------- */}
      <NearbyBusinesses businesses={nearby} fallbackCover={fallbackCover} hoursByBusiness={hoursByBusiness} />

      {/* ------------------- POPÜLER İŞLETMELER VE MARKALAR ----------------- */}
      <PopularBusinesses items={popular} fallbackCover={fallbackCover} hoursByBusiness={hoursByBusiness} />

      {/* ------------------------------ KATEGORİLER ------------------------- */}
      <section id="kategoriler" className="mx-auto mt-16 max-w-[1280px] scroll-mt-28 px-4 sm:px-6">
        <SectionHead
          eyebrow="Kategoriler"
          title="Kategorilere göre keşfet"
          desc="Restoran, market, giyim, teknoloji, hizmet ve daha fazlası. Bir kategoriye tıkla, o kategorideki işletmeleri gör."
          action={
            <Button href="/kategoriler" variant="secondary" size="sm" iconRight={<Icon.arrowRight size={14} />}>
              Tüm kategoriler
            </Button>
          }
        />
        {categories.length === 0 ? (
          <p className="rounded-[4px] border border-line bg-surface p-5 text-[0.88rem] text-muted">
            Henüz kayıtlı kategori yok.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {categories.map((c) => (
              <Link
                key={c.category}
                href={`/isletmeler?kategori=${encodeURIComponent(c.category)}`}
                className="card hover-lift flex items-center gap-3 p-4"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[3px] bg-accent-soft text-accent-700">
                  <Icon.tag size={16} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[0.9rem] font-semibold capitalize text-ink">{c.category}</span>
                  <span className="tabular block text-[0.74rem] text-muted">{num(c.n, locale.lang)} işletme</span>
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* ------------------------------ NASIL ÇALIŞIR ----------------------- */}
      <section id="nasil-calisir" className="mt-16 scroll-mt-28 border-y-2 border-line bg-surface">
        <div className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6">
          <SectionHead
            eyebrow="Nasıl Çalışır"
            title="İşletmeleri ve kampanyaları nasıl keşfedersin?"
            desc="DampingVar işletmeleri keşfetmeni ve dijital vitrinlerini incelemeni sağlar. Sipariş ve ödeme işletmenin kendi sisteminde tamamlanır."
          />
          <HowItWorks />
        </div>
      </section>

      {/* ----------------------------- FİNANSAL SINIR ----------------------- */}
      <section className="mx-auto mt-16 max-w-[1280px] px-4 sm:px-6" aria-label="Finansal sınır">
        <div className="rounded-[4px] border border-line bg-surface p-5">
          <p className="flex items-center gap-2 text-[0.86rem] font-semibold text-ink">
            <Icon.shield size={15} className="text-accent" /> Finansal sınır
          </p>
          <p className="mt-1.5 max-w-[110ch] text-[0.86rem] leading-relaxed text-muted">
            DampingVar doğrudan ödeme almaz; sepet, sipariş ve ödeme işletmenin kendi web sitesi ile müşteri
            arasında gerçekleşir. DampingVar&apos;ın görevi işletmeleri keşfetmeni, dijital vitrinlerini ve
            kampanyalarını incelemeni sağlamaktır.
          </p>
        </div>
      </section>
    </PublicShell>
  );
}
