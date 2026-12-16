import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { libraryItems } from "@/db/schema";
import { getActiveSubscription, getGameBySlug, getGames, getPlan, hasFullAccess } from "@/lib/account";
import { getCurrentUser } from "@/lib/auth";
import { formatNumber, formatPrice } from "@/lib/format";
import { LiveBadge } from "@/components/brand";
import { GameCover, GameCard } from "@/components/game-card";
import { PlayDemo } from "@/components/play-demo";
import { LibraryButton } from "@/components/library-button";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const game = await getGameBySlug(slug).catch(() => null);
  if (!game) return { title: "Oyun bulunamadı — TikMax" };
  return { title: `${game.title} — TikMax`, description: game.description.slice(0, 155) };
}

export default async function GameDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const game = await getGameBySlug(slug);
  if (!game || !game.isPublished) notFound();

  const [user, allGames, tamErisim, tekOyun] = await Promise.all([
    getCurrentUser().catch(() => null),
    getGames(),
    getPlan("tam-erisim"),
    getPlan("tek-oyun"),
  ]);
  const subscription = user ? await getActiveSubscription(user.id) : null;
  const fullAccess = hasFullAccess(subscription);

  let inLibrary = false;
  if (user) {
    const rows = await db
      .select({ id: libraryItems.id })
      .from(libraryItems)
      .where(and(eq(libraryItems.userId, user.id), eq(libraryItems.gameId, game.id)))
      .limit(1);
    inLibrary = Boolean(rows[0]);
  }

  const related = allGames.filter((item) => item.id !== game.id).slice(0, 5);

  return (
    <main className="starfield min-h-screen">
      <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
        <nav className="flex flex-wrap items-center gap-1.5 text-[0.75rem] text-white/35">
          <Link href="/" className="hover:text-white">Ana sayfa</Link>
          <span>/</span>
          <Link href="/oyunlar" className="hover:text-white">Oyunlar</Link>
          <span>/</span>
          <span className="text-white/65">{game.title}</span>
        </nav>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
          <div className="space-y-6">
            <div className="card overflow-hidden">
              <div className="grid gap-5 p-4 sm:grid-cols-[190px_1fr] sm:p-5">
                <div className="relative overflow-hidden rounded-2xl border border-white/10">
                  <GameCover game={game} className="aspect-[9/13] w-full" />
                  <span className="absolute left-2 top-2"><LiveBadge label={game.isFree ? "ÜCRETSİZ" : "PREMIUM"} /></span>
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="chip">{game.category}</span>
                    {game.isFree && <span className="chip !border-emerald-400/30 !bg-emerald-400/10 !text-emerald-300">Ücretsiz oyun</span>}
                    {inLibrary && <span className="chip !border-sky-400/30 !bg-sky-400/10 !text-sky-300">Kütüphanende</span>}
                  </div>
                  <h1 className="mt-3 text-balance text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl">
                    {game.title}
                  </h1>
                  <p className="mt-1 text-sm text-white/50">{game.subtitle}</p>
                  <p className="mt-4 text-sm leading-relaxed text-white/60">{game.description}</p>
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {game.tags.map((tag) => (
                      <span key={tag} className="chip">#{tag}</span>
                    ))}
                  </div>
                  <div className="mt-5 grid grid-cols-3 gap-2">
                    {[
                      { label: "Oyuncu", value: formatNumber(game.playerCount) },
                      { label: "Beğeni", value: formatNumber(game.likeCount) },
                      { label: "Kurulum", value: "2 dk" },
                    ].map((stat) => (
                      <div key={stat.label} className="rounded-xl border border-white/8 bg-black/25 px-3 py-2">
                        <p className="text-sm font-bold text-white">{stat.value}</p>
                        <p className="text-[0.65rem] text-white/40">{stat.label}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="card p-5">
              <h2 className="text-sm font-bold uppercase tracking-[0.16em] text-white/55">Nasıl oynanır?</h2>
              <ol className="mt-4 space-y-3">
                {game.howToPlay.map((step, index) => (
                  <li key={step} className="flex gap-3 text-[0.86rem] leading-relaxed text-white/60">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-white/8 text-[0.7rem] font-bold text-white/75">
                      {index + 1}
                    </span>
                    {step}
                  </li>
                ))}
              </ol>
            </div>

            <div>
              <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.16em] text-white/45">Canlı önizleme</h2>
              <PlayDemo
                gameTitle={game.title}
                gameSlug={game.slug}
                coverUrl={game.coverUrl}
                accent={game.accent}
                viewerSeed={game.playerCount}
                handle={user?.tiktokUsername ?? user?.name ?? null}
              />
              {!fullAccess && !game.isFree && (
                <p className="mt-3 rounded-xl border border-amber-400/25 bg-amber-400/8 px-3.5 py-2.5 text-[0.75rem] text-amber-200/90">
                  Önizleme herkese açıktır. Yayında kullanmak için Tam Erişim aboneliği ya da bu oyunun tekil lisansı gerekir.
                </p>
              )}
            </div>
          </div>

          <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
            <div className="card p-5">
              <p className="text-[0.68rem] font-bold uppercase tracking-[0.2em] text-[#ff8aa5]">
                {game.isFree ? "Ücretsiz erişim" : inLibrary ? "Lisans aktif" : "Erişim"}
              </p>
              <p className="mt-2 text-2xl font-extrabold text-white">
                {game.isFree ? "0 ₺" : inLibrary ? "Açık" : tamErisim ? `${formatPrice(tamErisim.priceCents, tamErisim.currency)} / ay` : "—"}
              </p>
              <p className="mt-1 text-[0.75rem] leading-relaxed text-white/45">
                {game.isFree
                  ? "Bu oyun tüm yayıncılara ücretsizdir. Kütüphaneye ekle ve hemen yayına al."
                  : inLibrary
                    ? "Bu oyun hesabına tanımlı. Oyunlarım sayfasından açıp yayına ekleyebilirsin."
                    : "Tam Erişim ile tüm oyunlar + yeni eklenenler açılır."}
              </p>
              <div className="mt-4 space-y-2">
                {game.isFree || inLibrary ? (
                  <LibraryButton gameId={game.id} inLibrary={inLibrary} isFree={game.isFree} loggedIn={Boolean(user)} slug={game.slug} />
                ) : (
                  <Link href={`/odeme?plan=tam-erisim&game=${game.slug}`} className="btn btn-primary w-full !py-3">
                    Tam Erişim al
                  </Link>
                )}
                {!game.isFree && !inLibrary && tekOyun && (
                  <Link href={`/odeme?plan=tek-oyun&game=${game.slug}`} className="btn btn-ghost w-full">
                    Sadece bu oyun · {formatPrice(tekOyun.priceCents, tekOyun.currency)}
                  </Link>
                )}
                {!user && (
                  <p className="text-center text-[0.7rem] text-white/35">
                    Hesabın yok mu?{" "}
                    <Link href={`/giris?next=/oyunlar/${game.slug}`} className="text-[#ff8aa5] underline">
                      Ücretsiz kayıt ol
                    </Link>
                  </p>
                )}
              </div>
            </div>

            <div className="card p-5">
              <h3 className="text-sm font-bold text-white">Yayın gereksinimleri</h3>
              <ul className="mt-3 space-y-2 text-[0.8rem] text-white/50">
                {[
                  "TikTok canlı yayın erişimi (1.000+ takipçi)",
                  "LIVE Studio, OBS veya telefon ekran paylaşımı",
                  "Kararlı internet bağlantısı",
                  "Maxi Widget opsiyonel, Tam Erişim'de dahil",
                ].map((item) => (
                  <li key={item} className="flex gap-2"><span className="text-emerald-400">✓</span>{item}</li>
                ))}
              </ul>
              <Link href="/hesap/kurulum" className="mt-4 inline-block text-[0.78rem] font-semibold text-[#ff8aa5] hover:text-white">
                Kurulum rehberini aç →
              </Link>
            </div>

            <div className="card border-[#ff5a82]/25 p-5">
              <h3 className="text-sm font-bold text-white">Bu oyunu beğendin mi?</h3>
              <p className="mt-1 text-[0.78rem] text-white/45">Yayındaki tüm oyunlar tek abonelikte. Yeni oyunlar ek ücretsiz.</p>
              <Link href="/fiyatlar" className="btn btn-primary mt-3 w-full">Fiyatları gör</Link>
            </div>
          </aside>
        </div>

        <section className="mt-12">
          <h2 className="mb-4 text-sm font-bold uppercase tracking-[0.16em] text-white/45">Benzer oyunlar</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {related.map((item, index) => (
              <GameCard key={item.id} game={item} index={index} />
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
