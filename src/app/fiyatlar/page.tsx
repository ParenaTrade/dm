import Link from "next/link";
import { getGames, getPlans } from "@/lib/account";
import { formatPrice } from "@/lib/format";
import { SectionHeading } from "@/components/brand";
import { GameCover } from "@/components/game-card";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Fiyatlar — TikBox",
  description: "Tam Erişim ile yayındaki tüm oyunlar. Tek oyun, ajans paketleri ve Maxi Widget seçenekleri.",
};

const COMPARE = [
  { label: "Tüm oyun kataloğu", full: true, single: false, agency: true },
  { label: "Sonradan eklenen oyunlar", full: true, single: false, agency: true },
  { label: "Maxi Widget (hediye/k) efektleri", full: true, single: true, agency: true },
  { label: "Sesli yorum ve lider listeleri", full: true, single: true, agency: true },
  { label: "Yayıncı paneli ve ajans yönetimi", full: false, single: false, agency: true },
  { label: "Telefon + bilgisayar kurulum desteği", full: true, single: true, agency: true },
];

export default async function PricingPage() {
  const [plans, games] = await Promise.all([getPlans(), getGames()]);
  const demo = plans.find((plan) => plan.slug === "deneme");
  const full = plans.find((plan) => plan.slug === "tam-erisim");
  const single = plans.find((plan) => plan.slug === "tek-oyun");
  const agency = plans.find((plan) => plan.slug === "ajans");
  const widget = plans.find((plan) => plan.slug === "maxi-widget");

  return (
    <main className="starfield min-h-screen">
      <section className="border-b border-white/6 bg-[radial-gradient(900px_420px_at_50%_-30%,rgba(255,45,94,0.2),transparent_70%)]">
        <div className="mx-auto w-full max-w-6xl px-4 py-12 text-center sm:px-6 sm:py-16">
          <p className="text-[0.7rem] font-bold uppercase tracking-[0.28em] text-white/40">Fiyatlar</p>
          <h1 className="mx-auto mt-3 max-w-2xl text-balance text-4xl font-extrabold leading-[1.03] tracking-tight text-white sm:text-5xl">
            Tek abonelik, <span className="gradient-text">tüm oyunlar</span>, sınırsız yayın
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-white/50">
            Aylık abonelik, tek tıkla iptal. Lisans ödeme sonrası anında tanımlanır; kart bilgisi saklanmaz.
          </p>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-4 lg:grid-cols-4">
          {plans.map((plan) => {
            const featured = plan.slug === "tam-erisim";
            return (
              <div
                key={plan.id}
                id={plan.slug}
                className={`card relative flex flex-col p-5 ${featured ? "border-[#ff5a82]/50 bg-[radial-gradient(500px_200px_at_50%_-20%,rgba(255,45,94,0.22),transparent_70%)] lg:scale-[1.02]" : ""}`}
              >
                {featured && (
                  <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full bg-gradient-to-r from-[#ff2d5e] to-[#ff7a56] px-3 py-0.5 text-[0.6rem] font-extrabold uppercase tracking-[0.14em] text-white">
                    En avantajlı
                  </span>
                )}
                <h2 className="text-base font-bold text-white">{plan.name}</h2>
                <p className="mt-0.5 min-h-[2.5rem] text-[0.74rem] leading-snug text-white/40">{plan.tagline}</p>
                <p className="mt-2 text-2xl font-extrabold text-white">
                  {plan.priceCents === 0 ? "Ücretsiz" : formatPrice(plan.priceCents, plan.currency)}
                  {plan.interval !== "once" && plan.priceCents > 0 && (
                    <span className="text-[0.72rem] font-medium text-white/40"> / ay</span>
                  )}
                </p>
                <ul className="mt-4 flex-1 space-y-2 text-[0.76rem] leading-snug text-white/50">
                  {plan.features.slice(0, 5).map((feature) => (
                    <li key={feature} className="flex gap-1.5">
                      <span className="text-emerald-400">✓</span>
                      {feature}
                    </li>
                  ))}
                </ul>
                <Link
                  href={`/odeme?plan=${plan.slug}`}
                  className={`btn mt-4 w-full ${featured ? "btn-primary" : "btn-ghost"}`}
                >
                  {plan.priceCents === 0 ? "Ücretsiz başla" : "Satın al"}
                </Link>
              </div>
            );
          })}
        </div>

        <p className="mt-4 text-center text-[0.72rem] text-white/35">
          Tüm fiyatlar KDV dahildir. Tek oyun paketi 30 gün geçerlidir, kalan süre başka oyuna taşınabilir.
          {demo && <> Deneme planı kart istemez.</>}
        </p>
      </section>

      <section className="mx-auto w-full max-w-6xl px-4 pb-14 sm:px-6">
        <div className="card overflow-hidden">
          <div className="grid grid-cols-4 gap-2 border-b border-white/8 px-4 py-3 text-[0.7rem] font-bold uppercase tracking-[0.12em] text-white/40">
            <span className="col-span-1">Karşılaştırma</span>
            <span className="text-center">Tam Erişim</span>
            <span className="text-center">Tek Oyun</span>
            <span className="text-center">Ajans</span>
          </div>
          {COMPARE.map((row) => (
            <div key={row.label} className="grid grid-cols-4 items-center gap-2 border-b border-white/5 px-4 py-2.5 text-[0.78rem] text-white/60 last:border-0">
              <span>{row.label}</span>
              <span className={`text-center ${row.full ? "text-emerald-400" : "text-white/20"}`}>{row.full ? "✓" : "—"}</span>
              <span className={`text-center ${row.single ? "text-emerald-400" : "text-white/20"}`}>{row.single ? "✓" : "—"}</span>
              <span className={`text-center ${row.agency ? "text-emerald-400" : "text-white/20"}`}>{row.agency ? "✓" : "—"}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="starfield border-y border-white/6 py-14">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <SectionHeading
            eyebrow="Paket detayları"
            title={<>İhtiyacına göre <span className="gradient-text">seç</span></>}
            description="Tek oyunla başla, ajans olarak ekibini yönet ya da Maxi Widget ile yayın efektlerini aç."
          />
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {[
              { plan: single, fallback: "Tek Oyun", note: "Yalnızca oynayacağın oyunu 30 günlüğüne aç. Kalan süreyi başka bir oyuna taşı.", cta: "Oyun seç" },
              { plan: agency, fallback: "Ajans Paketi", note: "Yayıncıların bütün oyunları tek ödemeyle aç. Ajans panelinden ekle, çıkar, kimin ne yayınladığını gör.", cta: "Teklif al" },
              { plan: widget, fallback: "Maxi Widget", note: "Hediye, takip, beğeni ve yorum efektleri + sesli yorum. Tam Erişim abonelerine dahil.", cta: "Widget detayı" },
            ].map((item) => (
              <div key={item.fallback} className="card card-hover p-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">{item.plan?.name ?? item.fallback}</h3>
                  <span className="text-[0.75rem] font-semibold text-[#ff8aa5]">
                    {item.plan ? formatPrice(item.plan.priceCents, item.plan.currency) : "—"}
                  </span>
                </div>
                <p className="mt-2 text-[0.8rem] leading-relaxed text-white/45">{item.note}</p>
                <Link
                  href={item.plan ? `/odeme?plan=${item.plan.slug}` : "/oyunlar"}
                  className="mt-4 inline-block text-[0.8rem] font-semibold text-[#ff8aa5] hover:text-white"
                >
                  {item.cta} →
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:items-center">
          <div>
            <h2 className="text-3xl font-extrabold leading-tight tracking-tight text-white">
              Tam Erişim ile açılan <span className="gradient-text">{games.length} oyun</span>
            </h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-white/50">
              Her hafta yeni oyun ekleniyor, aboneyken ek ücret ödemiyorsun. Ücretsiz oyunlarla bugün başla.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href="/odeme?plan=tam-erisim" className="btn btn-primary">
                Tam Erişim al{full ? ` · ${formatPrice(full.priceCents, full.currency)}` : ""}
              </Link>
              <Link href="/oyunlar" className="btn btn-ghost">Oyunları gez</Link>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {games.slice(0, 8).map((game, index) => (
              <Link key={game.id} href={`/oyunlar/${game.slug}`} className="overflow-hidden rounded-lg border border-white/10">
                <GameCover game={game} index={index} className="aspect-[9/13] w-full" />
              </Link>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
