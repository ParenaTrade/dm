import Link from "next/link";
import { getGames, getActiveSubscription, getLibrary, getPlans } from "@/lib/account";
import { getCurrentUser } from "@/lib/auth";
import { formatDate, formatNumber } from "@/lib/format";
import { CopyField, TransferLicenseForm, TrialButton } from "@/components/account-actions";
import { GameCover } from "@/components/game-card";
import { StatusPill } from "@/components/brand";

export const dynamic = "force-dynamic";

const GUIDE_STEPS = [
  { title: "Oyunu aç", text: "Oyunlarım'daki Oyna düğmesine bas. Oyun yeni sekmede açılır; ilk girişte e-posta ve şifre sorulur." },
  { title: "TikTok hesabını bağla", text: "Oyunun bağlantı kutusuna TikTok kullanıcı adını yaz ve Bağlan'a bas. Şifre istenmez." },
  { title: "Yayın linkini kopyala", text: "Kopyaladığın bağlantıyı LIVE Studio, OBS ya da telefon ekran paylaşımına ekle." },
];

export default async function AccountOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ odeme?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) return null;
  const { odeme } = await searchParams;
  const [subscription, library, games, plans] = await Promise.all([
    getActiveSubscription(user.id),
    getLibrary(user.id),
    getGames(),
    getPlans(),
  ]);

  const licensedIds = new Set(library.map((row) => row.game.id));
  const discover = games.filter((game) => !licensedIds.has(game.id)).slice(0, 4);
  const trial = plans.find((plan) => plan.slug === "deneme");

  return (
    <div className="space-y-5">
      {odeme === "basarili" && (
        <div className="rounded-2xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">
          🎉 Ödeme tamamlandı! Lisansın hesabına tanımlandı, oyunların aşağıda açık.
        </div>
      )}

      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Merhaba {user.name.split(" ")[0]} 👋
          </h1>
          <p className="mt-1 text-sm text-white/45">
            {library.length > 0
              ? `${library.length} oyunun açık. Oyna'ya bas, oyun paneli yeni sekmede açılır.`
              : "Henüz açık bir oyunun yok. Tam Erişim ile tüm oyunları aç ya da ücretsiz oyunlarla başla."}
          </p>
        </div>
        <Link href="/hesap/kurulum" className="btn btn-ghost shrink-0 !py-2.5">
          🎥 Oyunu yayına nasıl eklerim?
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4">
          <p className="text-[0.65rem] font-bold uppercase tracking-[0.16em] text-white/35">Açık oyun</p>
          <p className="mt-1.5 text-2xl font-extrabold text-white">
            {library.length}<span className="text-base font-medium text-white/30">/{games.length}</span>
          </p>
          <p className="mt-0.5 text-[0.7rem] text-white/35">
            {subscription?.planSlug === "tam-erisim" ? "Tüm oyunlar açık" : "Tek tek alınan oyunlar"}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-[0.65rem] font-bold uppercase tracking-[0.16em] text-white/35">En yakın bitiş</p>
          <p className="mt-1.5 text-2xl font-extrabold text-white">
            {subscription ? formatDate(subscription.endsAt) : "—"}
          </p>
          <p className="mt-0.5 text-[0.7rem] text-white/35">
            {subscription ? "Abonelik yenilemesi" : "Aktif aboneliğin yok"}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-[0.65rem] font-bold uppercase tracking-[0.16em] text-white/35">Üyelik</p>
          <p className="mt-1.5 flex items-center gap-2 text-xl font-extrabold text-white">
            {subscription?.planName ?? "Ücretsiz hesap"}
            {subscription && <StatusPill status={subscription.status} />}
          </p>
          <Link href="/hesap/abonelik" className="mt-0.5 inline-block text-[0.7rem] text-[#ff8aa5] hover:text-white">
            {subscription ? "Aboneliği yönet →" : "Tam Erişim'e geç →"}
          </Link>
        </div>
      </div>

      <div className="card border-[#ff5a82]/30 bg-[radial-gradient(500px_160px_at_0%_0%,rgba(255,45,94,0.16),transparent_70%)] p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="text-2xl">🎁</span>
            <div>
              <p className="text-sm font-bold text-white">Arkadaşını getir, ikinize de +7 gün</p>
              <p className="text-[0.76rem] text-white/45">
                Davet bağlantını yayıncı arkadaşlarına gönder; ilk satın alımında ikinize 7 gün eklenir.
              </p>
            </div>
          </div>
          <Link href="/hesap/davet" className="btn btn-ghost shrink-0 !py-2 !text-xs">Davet et →</Link>
        </div>
        <div className="mt-3 max-w-md">
          <CopyField value={`https://tikmax.tr/giris?ref=${user.referralCode}`} />
        </div>
      </div>

      <div className="card p-4">
        <p className="flex items-center gap-2 text-sm font-bold text-white">💳 Başka bir hesapta mı ödedin?</p>
        <p className="mt-1 text-[0.78rem] text-white/45">
          Ödemeyi <strong className="text-white/70">{user.email}</strong> yerine başka bir hesapla yaptıysan, o hesabın
          e-postası ve şifresiyle lisansını bu hesaba taşıyabilirsin.
        </p>
        <TransferLicenseForm verified={Boolean(user.emailVerifiedAt)} />
      </div>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-white">Oyunlarım</h2>
          <Link href="/hesap/oyunlarim" className="text-[0.75rem] font-semibold text-[#ff8aa5] hover:text-white">Tümü →</Link>
        </div>

        {library.length === 0 ? (
          <div className="card p-8 text-center">
            <p className="text-base font-bold text-white">Henüz açık bir oyunun yok</p>
            <p className="mx-auto mt-1.5 max-w-md text-[0.82rem] leading-relaxed text-white/45">
              Bir oyun al ya da hepsini tek üyelikte açan Tam Erişim&apos;i seç. Ödeme sonrası oyunlar burada hemen açılır.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link href="/fiyatlar" className="btn btn-primary">Fiyatları gör</Link>
              <Link href="/oyunlar" className="btn btn-ghost">Oyunlara göz at</Link>
              {trial && <TrialButton />}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {library.slice(0, 8).map((row, index) => (
              <div key={row.item.id} className="card overflow-hidden">
                <Link href={`/oyunlar/${row.game.slug}`} className="block">
                  <GameCover game={row.game} index={index} className="aspect-[16/10] w-full" />
                </Link>
                <div className="p-3">
                  <p className="truncate text-[0.82rem] font-bold text-white">{row.game.title}</p>
                  <p className="truncate text-[0.68rem] text-white/40">{row.game.subtitle}</p>
                  <div className="mt-2 flex gap-1.5">
                    <Link href={`/oyunlar/${row.game.slug}`} className="btn btn-primary flex-1 !px-2 !py-1.5 !text-[0.7rem]">
                      ▶ Oyna
                    </Link>
                    <Link href={`/oyunlar/${row.game.slug}`} className="btn btn-ghost !px-2 !py-1.5 !text-[0.7rem]">Nasıl?</Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {discover.length > 0 && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-white">Keşfet</h2>
            <span className="text-[0.72rem] text-white/35">Henüz açık olmayan oyunlar</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {discover.map((game, index) => (
              <Link key={game.id} href={`/oyunlar/${game.slug}`} className="card card-hover overflow-hidden">
                <div className="relative">
                  <GameCover game={game} index={index} className="aspect-[16/11] w-full" />
                  <span className="absolute left-2 top-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[0.58rem] font-bold text-white backdrop-blur">
                    {game.isFree ? "ÜCRETSİZ" : "🔒 KİLİTLİ"}
                  </span>
                </div>
                <p className="px-3 py-2 text-[0.78rem] font-semibold text-white/80">{game.title}</p>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="card p-5">
        <h2 className="text-sm font-bold uppercase tracking-[0.14em] text-white/45">Oyunu yayına ekleme</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {GUIDE_STEPS.map((step, index) => (
            <div key={step.title} className="rounded-xl border border-white/8 bg-black/25 p-3.5">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-[#ff2d5e] to-[#ff7a56] text-[0.7rem] font-extrabold text-white">
                {index + 1}
              </span>
              <p className="mt-2 text-[0.82rem] font-bold text-white">{step.title}</p>
              <p className="mt-1 text-[0.74rem] leading-relaxed text-white/40">{step.text}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Link href="/hesap/kurulum" className="btn btn-primary !py-2 !text-xs">Kurulum rehberi</Link>
          <span className="text-[0.7rem] text-white/35">
            Toplam {formatNumber(games.reduce((total, game) => total + game.playerCount, 0))} oyuncu bu oyunları oynadı.
          </span>
        </div>
      </section>
    </div>
  );
}
