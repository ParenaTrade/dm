import Link from "next/link";
import { getActiveSubscription, getGames, getLibrary } from "@/lib/account";
import { getCurrentUser } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { GameCover } from "@/components/game-card";
import { CopyField, RemoveLicenseButton } from "@/components/account-actions";
import { SessionPanel } from "@/components/session-panel";
import { listSessions, liveUrl, sessionLimitFor } from "@/lib/game-sessions";
import { isLicenseActive } from "@/lib/account";

export const dynamic = "force-dynamic";

export default async function MyGamesPage() {
  const user = await getCurrentUser();
  if (!user) return null;
  const [library, games, subscription, sessions] = await Promise.all([
    getLibrary(user.id),
    getGames(),
    getActiveSubscription(user.id),
    listSessions(user.id),
  ]);
  const sessionLimit = sessionLimitFor(subscription?.planSlug);
  const licensedIds = new Set(library.map((row) => row.game.id));
  const unlocked = games.filter((game) => !licensedIds.has(game.id));

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Oyunlarım</h1>
          <p className="mt-1 text-sm text-white/45">
            {library.length} lisans açık · {subscription?.planName ?? "Ücretsiz hesap"}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/oyunlar" className="btn btn-ghost !py-2 !text-xs">Oyun kataloğu</Link>
          <Link href="/fiyatlar" className="btn btn-primary !py-2 !text-xs">Tam Erişim</Link>
        </div>
      </div>

      {library.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="text-base font-bold text-white">Henüz açık bir oyunun yok</p>
          <p className="mx-auto mt-1.5 max-w-md text-[0.82rem] text-white/45">
            Ücretsiz oyunlarla başlayabilir ya da Tam Erişim ile tüm kataloğu açabilirsin.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Link href="/fiyatlar" className="btn btn-primary">Fiyatları gör</Link>
            <Link href="/oyunlar" className="btn btn-ghost">Oyunlara göz at</Link>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {library.map((row, index) => (
            <div key={row.item.id} className="card flex flex-col gap-3 p-3.5 sm:flex-row sm:items-start">
              <Link href={`/oyunlar/${row.game.slug}`} className="w-full shrink-0 overflow-hidden rounded-xl sm:w-32">
                <GameCover game={row.game} index={index} className="aspect-[16/10] w-full sm:aspect-[9/13]" />
              </Link>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-white">{row.game.title}</h2>
                  <span className="chip !text-[0.6rem]">{row.game.category}</span>
                  <span className="chip !border-emerald-400/25 !bg-emerald-400/10 !text-[0.6rem] !text-emerald-300">
                    Lisans aktif
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-[0.76rem] leading-relaxed text-white/40">{row.game.subtitle}</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <CopyField value={row.item.licenseKey} label="Lisans anahtarı" />
                  <div className="rounded-xl border border-white/8 bg-black/20 px-3 py-2">
                    <p className="text-[0.6rem] font-bold uppercase tracking-[0.16em] text-white/30">Bitiş</p>
                    <p className="text-[0.78rem] text-white/70">
                      {row.item.endsAt ? formatDate(row.item.endsAt) : "Süresiz (Tam Erişim / ücretsiz)"}
                    </p>
                  </div>
                </div>
                <SessionPanel
                  libraryItemId={row.item.id}
                  limit={sessionLimit}
                  disabled={!isLicenseActive(row.item, row.game)}
                  sessions={sessions
                    .filter((s) => s.libraryItemId === row.item.id)
                    .map((s) => ({ id: s.id, label: s.label, status: s.status, liveUrl: liveUrl(s.token) }))}
                />
              </div>
              <div className="flex shrink-0 flex-col items-stretch gap-2 sm:w-32">
                <Link href={`/oyunlar/${row.game.slug}`} className="btn btn-primary !py-2 !text-xs">▶ Oyna</Link>
                <Link href="/hesap/kurulum" className="btn btn-ghost !py-2 !text-xs">Yayına ekle</Link>
                <div className="text-center"><RemoveLicenseButton gameId={row.game.id} /></div>
              </div>
            </div>
          ))}
        </div>
      )}

      {unlocked.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.14em] text-white/40">Kilitli oyunlar</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {unlocked.slice(0, 8).map((game, index) => (
              <Link key={game.id} href={`/oyunlar/${game.slug}`} className="card card-hover overflow-hidden">
                <div className="relative">
                  <GameCover game={game} index={index} className="aspect-[16/11] w-full" />
                  <span className="absolute right-2 top-2">🔒</span>
                </div>
                <p className="px-2.5 py-2 text-[0.75rem] font-semibold text-white/75">{game.title}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
