import Link from "next/link";
import { getGames, getPlans } from "@/lib/account";
import { formatPrice } from "@/lib/format";
import { SectionHeading } from "@/components/brand";
import { GameGrid } from "@/components/game-grid";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Oyunlar — TikMax",
  description: "TikTok canlı yayınında oynayabileceğin 127+ Türkçe oyun. Ücretsiz oyunlarla hemen başla.",
};

export default async function GamesPage() {
  const [games, plans] = await Promise.all([getGames(), getPlans()]);
  const fullPlan = plans.find((plan) => plan.slug === "tam-erisim");
  const freeCount = games.filter((game) => game.isFree).length;
  const totalPlayers = games.reduce((total, game) => total + game.playerCount, 0);

  return (
    <main className="starfield min-h-screen">
      <section className="border-b border-white/6 bg-[radial-gradient(900px_400px_at_50%_-20%,rgba(255,45,94,0.18),transparent_70%)]">
        <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-[0.7rem] font-bold uppercase tracking-[0.28em] text-white/40">Oyun kataloğu</p>
              <h1 className="mt-3 text-balance text-4xl font-extrabold leading-[1.02] tracking-tight text-white sm:text-5xl">
                Yayınına uygun <span className="gradient-text">oyunu seç</span>
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/50">
                Yorum, beğeni ve hediye ile oynanan Türkçe oyunlar. Ücretsiz olanlarla bugün başla; Tam Erişim ile
                tüm katalog açılır ve yeni oyunlar otomatik gelir.
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                <span className="chip">{games.length} yayın oyunu</span>
                <span className="chip">{freeCount} ücretsiz oyun</span>
                <span className="chip">{totalPlayers.toLocaleString("tr-TR")} toplam oyuncu</span>
              </div>
            </div>
            {fullPlan && (
              <div className="card w-full max-w-sm border-[#ff5a82]/30 p-5">
                <p className="text-[0.68rem] font-bold uppercase tracking-[0.2em] text-[#ff8aa5]">Tam Erişim</p>
                <p className="mt-1 text-2xl font-extrabold text-white">
                  {formatPrice(fullPlan.priceCents, fullPlan.currency)}
                  <span className="text-sm font-medium text-white/40"> / ay</span>
                </p>
                <p className="mt-1 text-[0.75rem] text-white/45">Tüm oyunlar + eklenen yenileri açık</p>
                <Link href="/fiyatlar" className="btn btn-primary mt-4 w-full">Tüm oyunları aç</Link>
                <p className="mt-2 text-center text-[0.65rem] text-white/30">Tek tıkla iptal · kart bilgisi saklanmaz</p>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 sm:py-12">
        <GameGrid games={games} />
      </section>

      <section className="mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6">
        <div className="card flex flex-col items-start justify-between gap-4 border-[#ff5a82]/25 bg-[radial-gradient(600px_200px_at_0%_0%,rgba(255,45,94,0.18),transparent_70%)] p-6 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-bold text-white">Aradığın oyun listede yok mu?</h2>
            <p className="mt-1 text-sm text-white/45">
              Haftada yeni oyunlar ekliyoruz. İstek bırak, sıradaki oyun senin olsun.
            </p>
          </div>
          <div className="flex gap-2">
            <Link href="/destek" className="btn btn-ghost">İstek bırak</Link>
            <Link href="/fiyatlar" className="btn btn-primary">Fiyatları gör</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
