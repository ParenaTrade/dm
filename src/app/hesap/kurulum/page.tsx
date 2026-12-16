import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { getActiveSubscription, getLibrary } from "@/lib/account";
import { CopyField } from "@/components/account-actions";
import { listSessions, liveUrl } from "@/lib/game-sessions";

export const dynamic = "force-dynamic";

const DEVICES = [
  {
    name: "Android",
    icon: "🤖",
    steps: [
      "TikTok uygulamasında CANLI'ya bas ve yayın türünü 'Oyun' seç.",
      "Oyunu tarayıcıda aç (Chrome önerilir) ve TikTok hesabını bağla.",
      "Ekran paylaşımı / yayın seçeneğinden tarayıcı penceresini seç.",
      "Oyunu dikey modda açtıysan telefonu çevirmeden yayınlayabilirsin.",
    ],
  },
  {
    name: "iPhone / iPad",
    icon: "🍎",
    steps: [
      "TikTok'ta CANLI > Ekran paylaşımı akışını başlat.",
      "Kontrol Merkezi'nden Ekran Kaydı'nı başlat.",
      "Safari'de oyunu aç, TikTok hesabını bağla.",
      "Yayını bitirirken önce kaydı durdur, sonra canlıyı kapat.",
    ],
  },
  {
    name: "Bilgisayar",
    icon: "🖥️",
    steps: [
      "TikTok LIVE Studio'yu kur ve TikTok hesabınla giriş yap.",
      "Kaynak ekle > Tarayıcı/Kamera ve oyun bağlantısını seç.",
      "Oyunu 1080x1920 dikey alanda konumlandır.",
      "Ses için 'Masaüstü sesi' kaynağını ekle, yayını başlat.",
    ],
  },
];

const TROUBLES = [
  { q: "Oyun bağlanmıyor, 'TikTok hesabı bulunamadı' diyor", a: "Kullanıcı adını @ işareti olmadan yazdığından emin ol. TikTok hesabında canlı yayın açık olmalı; yayını başlatmadan bağlantı kurulamaz." },
  { q: "Yorumlar ekrana düşmüyor", a: "Yayını yenileyip oyundaki Bağlantıyı yeniden kur. Tarayıcıda üçüncü taraf çerezleri engelliyse izin ver." },
  { q: "Ses gelmiyor", a: "Yayın programında masaüstü ses kaynağının açık olduğunu kontrol et. Telefonda medya sesini yayına dahil et." },
  { q: "Lisansım tanımlanmadı", a: "Ödemeyi farklı e-posta ile yaptıysan Hesabım sayfasındaki 'Başka e-postayla mı ödedin?' kutusuna o adresi yaz. Sorun sürerse WhatsApp desteğine yaz." },
];

export default async function SetupPage() {
  const user = await getCurrentUser();
  if (!user) return null;
  const [library, subscription, sessions] = await Promise.all([
    getLibrary(user.id),
    getActiveSubscription(user.id),
    listSessions(user.id),
  ]);
  // Yayın bağlantısı: çalışan (yoksa ilk) oturumun /live/<token> adresi.
  const activeSession = sessions.find((s) => s.status === "running") ?? sessions[0];
  const streamLink = activeSession ? liveUrl(activeSession.token) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Oyunu yayına ekleme</h1>
          <p className="mt-1 text-sm text-white/45">İndirme yok, ek program yok: yaklaşık 2 dakika.</p>
        </div>
        <span className="chip !text-[0.68rem]">
          {subscription ? `${subscription.planName} · ${library.length} oyun açık` : "Ücretsiz hesap"}
        </span>
      </div>

      <div className="card border-[#ff5a82]/30 bg-[radial-gradient(600px_200px_at_0%_0%,rgba(255,45,94,0.14),transparent_70%)] p-4">
        <p className="text-sm font-bold text-white">Yayın bağlantın</p>
        <p className="mt-1 text-[0.76rem] text-white/45">
          Bu bağlantıyı yayın penceresine ekleyerek yorum ve hediyeleri oyuna bağla.
        </p>
        <div className="mt-3">
          {streamLink ? (
            <CopyField value={streamLink} />
          ) : (
            <p className="text-[0.78rem] text-white/60">
              Henüz yayın oturumun yok. <Link href="/hesap/oyunlarim" className="underline">Oyunlarım</Link> sayfasında bir oyunun altından “+ Oturum aç” ile bağlantını oluştur.
            </p>
          )}
        </div>
        {library.length === 0 && (
          <p className="mt-2 text-[0.74rem] text-amber-200/80">
            Henüz açık oyunun yok. <Link href="/oyunlar" className="underline">Ücretsiz bir oyunla</Link> başlayabilirsin.
          </p>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {DEVICES.map((device) => (
          <div key={device.name} className="card p-4">
            <div className="flex items-center gap-2">
              <span className="text-lg">{device.icon}</span>
              <h2 className="text-sm font-bold text-white">{device.name}</h2>
            </div>
            <ol className="mt-3 space-y-2.5">
              {device.steps.map((step, index) => (
                <li key={step} className="flex gap-2.5 text-[0.76rem] leading-relaxed text-white/50">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#ff2d5e] to-[#ff7a56] text-[0.6rem] font-bold text-white">
                    {index + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>

      <div className="card p-5">
        <h2 className="text-sm font-bold text-white">Sık yaşanan sorunlar</h2>
        <div className="mt-3 space-y-2">
          {TROUBLES.map((item) => (
            <details key={item.q} className="rounded-xl border border-white/8 bg-black/20 px-3.5 py-2.5">
              <summary className="cursor-pointer text-[0.8rem] font-semibold text-white/80">{item.q}</summary>
              <p className="mt-2 text-[0.76rem] leading-relaxed text-white/45">{item.a}</p>
            </details>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/destek" className="btn btn-primary !py-2 !text-xs">WhatsApp destek</Link>
          <Link href="/hesap/oyunlarim" className="btn btn-ghost !py-2 !text-xs">Oyunlarım</Link>
        </div>
      </div>
    </div>
  );
}
