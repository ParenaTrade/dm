import { CoverImage } from "@/components/cover-image";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { liveStreamers } from "@/db/schema";
import { getGames, getPlans, getSiteStats } from "@/lib/account";
import { formatNumber, formatPrice } from "@/lib/format";
import { AvatarBubble, CtaPair, LiveBadge, SectionHeading } from "@/components/brand";
import { GameCover } from "@/components/game-card";
import { GameGrid } from "@/components/game-grid";

export const dynamic = "force-dynamic";

const FAQ = [
  {
    q: "TikTok oyunlarını yayına eklemek için ek program gerekiyor mu?",
    a: "Hayır. TikMax oyunları tarayıcı üzerinde çalışır ve TikTok LIVE Studio ya da TikTok uygulamasının ekran paylaşımı ile yayına eklenir. TikTokFinity gibi ek programlar gerekmez; Maxi Widget da platforma dahildir.",
  },
  {
    q: "Telefondan yayın yapabilir miyim?",
    a: "Evet. Android ve iPhone üzerinden TikTok uygulamasının canlı yayın ekran paylaşımını kullanabilirsin. Bilgisayar şart değil; LIVE Studio, OBS veya telefon fark etmez.",
  },
  {
    q: "Aboneliğimi nasıl iptal ederim?",
    a: "Hesabım > Aboneliklerim sayfasından tek tıkla iptal edebilirsin. İptal ettiğinde dönem sonuna kadar tüm oyunlar açık kalır ve yeni ücret alınmaz.",
  },
  {
    q: "Ödemeyi başka bir e-posta ile yaptım, lisansımı taşıyabilir miyim?",
    a: "Evet. Ödeme yaptığın e-posta adresini Hesabım sayfasındaki \"Başka e-postayla mı ödedin?\" kutusuna yaz. Doğrulama sonrası lisans yeni hesabına taşınır.",
  },
  {
    q: "Suistimal ve telif konusunda politika nedir?",
    a: "Platformdaki tüm oyun içerikleri demo/gösteri amaçlıdır. Yayıncı'nın TikTok kurallarına ve topluluk kurallarına uyması gerekir. Tüm ödemeler kart bilgisi saklanmadan işlenir.",
  },
  {
    q: "Oyunlar Türkçe mi?",
    a: "Evet. Türkçe sesli sunucu, Türkçe yorumlar ve Türkçe oyun içi metinler standarttır. Yorumlar ve hediyeler anında oyuna yansır.",
  },
];

export default async function HomePage() {
  const [games, plans, stats, streamers] = await Promise.all([
    getGames(),
    getPlans(),
    getSiteStats(),
    db.select().from(liveStreamers).where(eq(liveStreamers.isLive, true)).orderBy(liveStreamers.sortOrder).catch(() => []),
  ]);

  const fullPlan = plans.find((plan) => plan.slug === "tam-erisim") ?? plans[0];
  const featured = games.filter((game) => game.featured).slice(0, 8);
  const showcase = games.filter((game) => game.coverUrl).slice(0, 6);
  const leftStreamers = streamers.slice(0, 4);
  const rightStreamers = streamers.slice(4, 8);

  return (
    <main>
      {/* ---------------------------------------------------------------- HERO */}
      <section className="starfield relative overflow-hidden border-b border-white/6">
        <div className="hero-glow" />
        <div className="relative mx-auto w-full max-w-7xl px-4 pb-14 pt-12 sm:px-6 sm:pt-16">
          <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
            <Link href={`/oyunlar/${games[0]?.slug ?? "harita-fethi-2"}`} className="chip fade-up !border-white/15 !bg-white/[0.06] !text-white/80">
              <span className="rounded-full bg-[#ff2d5e] px-1.5 py-0.5 text-[0.6rem] font-bold text-white">Yeni oyun</span>
              {games[0]?.title ?? "Harita Fethi 2"}
              <span className="opacity-50">›</span>
            </Link>

            <p className="mt-7 text-sm font-medium text-white/60 sm:text-base">
              TikTok canlı yayınını izleyicilerinle oyuna çevir!
            </p>
            <h1 className="mt-3 text-balance text-[2.6rem] font-extrabold leading-[0.98] tracking-[-0.03em] text-white sm:text-6xl lg:text-[4.4rem]">
              Yayınını oyuna çevir,
              <br />
              TikMax ile <span className="gradient-text">canlı ol.</span>
            </h1>
            <p className="mt-6 max-w-xl text-pretty text-[0.95rem] leading-relaxed text-white/55 sm:text-base">
              İzleyicilerin yorum, beğeni ve hediyeleriyle oynanan <strong className="font-semibold text-white/85">Türkçe</strong> yayın oyunları.
              İndirme yok, TikTokFinity yok, ek program yok: satın al, tek bir linki yayınına ekle, oyun başlasın.
            </p>
            <div className="mt-8 w-full sm:w-auto">
              <CtaPair />
            </div>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[0.78rem] text-white/50">
              <span className="flex items-center gap-1.5"><span className="text-emerald-400">✓</span> Kurulum 2 dakika</span>
              <span className="flex items-center gap-1.5"><span className="text-emerald-400">✓</span> LIVE Studio, OBS ve telefon</span>
              <span className="flex items-center gap-1.5"><span className="text-emerald-400">✓</span> Türkçe sesli sunucu</span>
              <span className="flex items-center gap-1.5"><span className="text-emerald-400">✓</span> Lisans anında tanımlanır</span>
            </div>
            <button
              type="button"
              className="mt-5 inline-flex cursor-default items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 py-1.5 text-[0.75rem] text-white/60"
            >
              📱 <strong className="font-semibold text-white/85">Telefondan da yayın yapabilirsin.</strong>
              Bilgisayar şart değil.
            </button>
          </div>

          {/* yüzen yayıncı kartları (masaüstü) */}
          <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-64 flex-col justify-center gap-3 pl-2 xl:flex">
            {leftStreamers.map((streamer, index) => (
              <div
                key={streamer.id}
                className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-white/10 bg-[#0f0d17]/85 p-1.5 pr-4 backdrop-blur"
                style={{ transform: `translateX(${index % 2 === 0 ? 0 : 26}px)` }}
              >
                <span className="relative">
                  <AvatarBubble name={streamer.handle} accent={streamer.accent} size={38} />
                  <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 scale-90"><LiveBadge /></span>
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[0.75rem] font-semibold text-white/85">@{streamer.handle}</span>
                  <span className="block truncate text-[0.66rem] text-white/40">{streamer.gameTitle}</span>
                </span>
              </div>
            ))}
          </div>
          <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-64 flex-col justify-center gap-3 pr-2 xl:flex">
            {rightStreamers.map((streamer, index) => (
              <div
                key={streamer.id}
                className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-white/10 bg-[#0f0d17]/85 p-1.5 pr-4 backdrop-blur"
                style={{ transform: `translateX(${index % 2 === 0 ? 0 : -26}px)` }}
              >
                <span className="relative">
                  <AvatarBubble name={streamer.handle} accent={streamer.accent} size={38} />
                  <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 scale-90"><LiveBadge /></span>
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[0.75rem] font-semibold text-white/85">@{streamer.handle}</span>
                  <span className="block truncate text-[0.66rem] text-white/40">{streamer.gameTitle}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------- PRICING TEASER */}
      <section className="relative mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="relative overflow-hidden rounded-[28px] border border-[#ff3d68]/30 bg-[radial-gradient(120%_140%_at_0%_0%,rgba(255,45,94,0.22),transparent_55%),linear-gradient(180deg,#120e1a,#0b0912)] p-6 sm:p-10">
          <div className="grid gap-10 lg:grid-cols-[1.05fr_1fr] lg:items-center">
            <div>
              <span className="inline-flex items-center rounded-full bg-gradient-to-r from-[#ff2d5e] to-[#ff7a56] px-3 py-1 text-[0.62rem] font-extrabold uppercase tracking-[0.16em] text-white">
                En avantajlı
              </span>
              <h2 className="mt-4 text-balance text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-[2.6rem]">
                Tam Erişim: <span className="gradient-text">{stats.games} oyunun hepsi</span> tek üyelikte
              </h2>
              <p className="mt-2 text-sm text-white/45">Tüm oyunlar + sonradan eklenen tüm oyunlar açık</p>

              <div className="mt-5 flex items-end gap-2">
                <span className="text-4xl font-extrabold tracking-tight text-white">
                  {fullPlan ? formatPrice(fullPlan.priceCents, fullPlan.currency) : "17,99 $"}
                </span>
                <span className="pb-1 text-sm text-white/40">/ ay</span>
                <span className="mb-1 ml-2 rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[0.65rem] text-white/60">
                  KDV dahil
                </span>
              </div>

              <div className="mt-5 rounded-2xl border border-white/8 bg-black/25 p-4">
                <p className="flex items-center gap-2 text-sm font-semibold text-white">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-[#ff2d5e] to-[#ff7a56] text-xs">▤</span>
                  Maxi Widget dahil: ek program gerekmez
                </p>
                <p className="mt-1.5 text-[0.78rem] leading-relaxed text-white/45">
                  TikTokFinity&apos;de ayrıca kurduğun yayın araçları Tam Erişim&apos;e dahil.
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {["Hediye uyarıları", "Sesli yorum", "Racon videoları", "Hediye kavanozu", "Lider listeleri", "Hedef çubukları"].map((tag) => (
                    <span key={tag} className="chip !border-[#ff5a82]/30 !bg-[#ff2d5e]/10 !text-[#ffa9be]">{tag}</span>
                  ))}
                </div>
              </div>

              <ul className="mt-5 space-y-2 text-[0.84rem] text-white/60">
                {[
                  "Halay, horon, kına, yarış, bilgi yarışması: hepsi açık",
                  "Yeni çıkan oyunlar ek ücret olmadan gelir",
                  "Bilgisayardan (LIVE Studio, OBS) ya da telefondan yayın",
                  "Lisans ödemeden hemen sonra tanımlanır",
                ].map((item) => (
                  <li key={item} className="flex gap-2">
                    <span className="text-emerald-400">✓</span> {item}
                  </li>
                ))}
              </ul>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link href="/fiyatlar" className="btn btn-primary">
                  Satın al — {fullPlan ? formatPrice(fullPlan.priceCents, fullPlan.currency) : "17,99 $"} / ay
                </Link>
                <Link href="/giris" className="btn btn-ghost">Ücretsiz dene</Link>
              </div>
              <p className="mt-3 text-[0.7rem] text-white/35">
                ✓ Aylık abonelik · Hesabım&apos;dan tek tıkla iptal · Ödeme sonrası lisans anında tanımlanır
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {showcase.map((game, index) => (
                <Link
                  key={game.id}
                  href={`/oyunlar/${game.slug}`}
                  className={`group overflow-hidden rounded-xl border border-white/10 bg-[#0d0b14] ${index === 0 ? "col-span-2 row-span-2" : ""}`}
                >
                  <GameCover game={game} index={index} className={index === 0 ? "aspect-[4/3] w-full" : "aspect-square w-full"} />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ SHOWCASE */}
      <section id="nasil-calisir" className="starfield relative border-y border-white/6 py-14 sm:py-20">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <SectionHeading
            eyebrow="Gerçek oyun ekranları"
            title={<><span className="text-white">Yayında </span><span className="gradient-text">böyle görünür</span></>}
            description="İzleyicinin TikTok'ta gördüğü ekran bu. Yorum yazan oyuna girer, beğeni ve takip anında ekrana yansır."
          />
          <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {showcase.map((game, index) => (
              <Link
                key={game.id}
                href={`/oyunlar/${game.slug}`}
                className="group relative overflow-hidden rounded-[22px] border border-white/12 bg-[#0c0a12] shadow-[0_20px_50px_-30px_rgba(0,0,0,0.9)] transition hover:-translate-y-1.5 hover:border-[#ff5a82]/50"
              >
                <GameCover game={game} index={index} className="aspect-[9/16] w-full" />
                <span className="absolute left-2 top-2"><LiveBadge label="OYNA" /></span>
                <div className="absolute inset-x-0 bottom-0 p-2.5">
                  <p className="text-[0.72rem] font-bold leading-tight text-white">{game.title}</p>
                  <p className="mt-0.5 text-[0.62rem] leading-tight text-white/55">{game.subtitle}</p>
                </div>
              </Link>
            ))}
          </div>
          <div className="mt-8 text-center">
            <Link href="/oyunlar" className="btn btn-ghost">Tüm oyunları gör →</Link>
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------------- CATALOG */}
      <section className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <SectionHeading
            center={false}
            eyebrow="Katalog"
            title={<>En çok yayınlanan <span className="gradient-text">oyunlar</span></>}
            description={`${stats.games}+ yayın oyunu, her hafta yenileri eklenir. Ücretsiz oyunlarla hemen başla.`}
          />
          <Link href="/oyunlar" className="btn btn-ghost shrink-0">Kataloğu aç →</Link>
        </div>
        <GameGrid games={featured} showFilters={false} />
        <div className="mt-8 grid gap-3 sm:grid-cols-3">
          {[
            { title: "Tek oyun", price: "249 ₺'den başlar", text: "Yalnızca oynayacağın oyunu 30 günlüğüne aç, istersen kalan süreni başka bir oyuna taşı.", href: "/fiyatlar#tek-oyun", cta: "Oyunlara göz at →" },
            { title: "Ajanslar için", price: "teklifle", text: "Yayıncıların bütün oyunları tek ödemeyle aç. Ajans panelinden yayıncı ekle, çıkar.", href: "/fiyatlar#ajans", cta: "Ajans paketleri →" },
            { title: "Maxi Widget", price: "250 ₺ / 30 gün", text: "Hediye, takip, beğeni ve yorum efektleri. Tam Erişim abonelerine dahil.", href: "/hesap/widget", cta: "Widget'ı gör →" },
          ].map((card) => (
            <div key={card.title} className="card card-hover flex flex-col justify-between p-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-white">{card.title}</h3>
                  <span className="text-[0.72rem] font-semibold text-white/50">{card.price}</span>
                </div>
                <p className="mt-2 text-[0.82rem] leading-relaxed text-white/45">{card.text}</p>
              </div>
              <Link href={card.href} className="mt-4 text-[0.8rem] font-semibold text-[#ff8aa5] hover:text-[#ffb0c2]">
                {card.cta}
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* --------------------------------------------------------------- KURULUM */}
      <section id="kurulum" className="starfield relative border-y border-white/6 py-14 sm:py-20">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <SectionHeading
            eyebrow="Kurulum"
            title={<>İndirme yok, ek program yok: <span className="gradient-text">yaklaşık 2 dakika</span></>}
            description="Bilgisayar, Android telefon, iPhone, iPad veya Android tablet — hepsinde adım adım rehber."
          />
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {[
              { step: "01", title: "Lisansı hesabına ekle", text: "Satın al ya da ücretsiz deneme başlat. Lisans ödeme sonrası anında hesabına tanımlanır, e-posta beklemene gerek kalmaz." },
              { step: "02", title: "Oyunu aç, TikTok'u bağla", text: "Hesabım > Oyunlarım bölümünden oyunu aç, TikTok kullanıcı adını yaz ve Bağlan'a bas. Şifre istenmez." },
              { step: "03", title: "Yayın linkini kopyala, yayına ekle", text: "Kopyaladığın bağlantıyı LIVE Studio, OBS ya da telefondan ekran paylaşımı ile yayına ekle. Gerisi otomatik." },
            ].map((item) => (
              <div key={item.step} className="card card-hover p-6">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-[#ff2d5e] to-[#ff7a56] text-sm font-extrabold text-white">
                    {item.step}
                  </span>
                  <h3 className="text-sm font-bold text-white">{item.title}</h3>
                </div>
                <p className="mt-3 text-[0.83rem] leading-relaxed text-white/45">{item.text}</p>
              </div>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <span className="chip">📱 Android</span>
            <span className="chip">🍎 iPhone / iPad</span>
            <span className="chip">🖥️ Bilgisayar (LIVE Studio / OBS)</span>
            <Link href="/hesap/kurulum" className="text-[0.8rem] font-semibold text-[#ff8aa5] hover:text-white">
              Adım adım rehberi aç →
            </Link>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------- FAQ */}
      <section id="sss" className="mx-auto w-full max-w-4xl px-4 py-14 sm:px-6 sm:py-20">
        <SectionHeading eyebrow="Sık sorulanlar" title={<>Merak edilen <span className="gradient-text">her şey</span></>} />
        <div className="mt-8 space-y-2.5">
          {FAQ.map((item) => (
            <details key={item.q} className="card group px-5 py-4 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer items-center justify-between gap-4 text-sm font-semibold text-white/85">
                {item.q}
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-white/15 text-white/50 transition group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-3 text-[0.84rem] leading-relaxed text-white/50">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* --------------------------------------------------------------- FINAL CTA */}
      <section className="mx-auto w-full max-w-7xl px-4 pb-8 sm:px-6">
        <div className="starfield relative overflow-hidden rounded-[28px] border border-white/10 bg-[linear-gradient(120deg,#180d18,#0b0912_60%)] p-8 text-center sm:p-14">
          <div className="hero-glow" />
          <div className="relative">
            <h2 className="mx-auto max-w-2xl text-balance text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl">
              Yayınına bir link ekle, <span className="gradient-text">oyun başlasın</span>
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-white/50">
              Ücretsiz oyunlarla başla, hazır olduğunda Tam Erişim&apos;e geç.
            </p>
            <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link href="/giris" className="btn btn-primary w-full sm:w-auto">Ücretsiz hesap aç</Link>
              <Link href="/fiyatlar" className="btn btn-ghost w-full sm:w-auto">Fiyatları incele</Link>
            </div>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-[0.75rem] text-white/45">
              <span><strong className="text-white">{games.length}</strong> yayın oyunu</span>
              <span><strong className="text-white">2 dk</strong> kurulum</span>
              <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> WhatsApp canlı destek</span>
            </div>
          </div>
        </div>
      </section>

      {/* mini hero cover şeridi */}
      <section className="mx-auto w-full max-w-7xl overflow-hidden px-4 pb-10 sm:px-6">
        <div className="marquee-wrap relative">
          <div className="marquee-track py-2">
            {[...games, ...games].slice(0, 16).map((game, index) => (
              <Link
                key={`${game.id}-${index}`}
                href={`/oyunlar/${game.slug}`}
                className="group w-[112px] shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#0c0a12]"
              >
                {game.coverUrl ? (
                  <div className="relative aspect-[9/13] w-full">
                    <CoverImage src={game.coverUrl} alt={game.title} sizes="112px" className="object-cover opacity-85 transition group-hover:opacity-100" fallback={<GameCover game={game} index={index} className="absolute inset-0" />} />
                  </div>
                ) : (
                  <GameCover game={game} index={index} className="aspect-[9/13] w-full" />
                )}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-7xl px-4 pb-14 sm:px-6">
        <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-white/8 bg-white/[0.02] px-5 py-4 text-center sm:flex-row sm:text-left">
          <p className="text-[0.78rem] text-white/45">
            {streamers.length > 0
              ? <>Yayıncı etkinlik özeti: <strong className="text-white/80">{formatNumber(streamers.reduce((total, item) => total + item.viewers, 0))}</strong> izleyici şu anda TikMax yayınlarını izliyor.</>
              : <>Kurulumda takıldın mı? Destek ekibi yardımcı olur.</>}
          </p>
          <Link href="/destek" className="text-[0.78rem] font-semibold text-[#ff8aa5] hover:text-white">
            Sana da kuralım → WhatsApp destek
          </Link>
        </div>
      </div>
    </main>
  );
}
