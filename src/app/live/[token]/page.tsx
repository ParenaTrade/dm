import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { engineUrlFor, getLiveSession } from "@/lib/game-sessions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Canlı oyun — TikBox", robots: { index: false, follow: false } };

/**
 * Aboneye özel yayın bağlantısı (TikBox altyapısı). Menü yok; yalnızca bu oturumun ekranı
 * (1080×1920 dikey uyumlu). GAME_ENGINE_URL tanımlıysa oyun motoru tam ekran gömülür.
 */
export default async function LivePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const live = await getLiveSession(token);
  if (!live) notFound();

  const running = live.session.status === "running" && live.licenseActive;
  const engine = running ? engineUrlFor(live.game.slug, token) : null;

  return (
    <main className="fixed inset-0 z-[100] bg-black text-white">
      {engine ? (
        <iframe
          src={engine}
          title={live.game.title}
          className="h-full w-full border-0"
          allow="autoplay; fullscreen"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center p-8 text-center">
          <div>
            <p className="text-4xl font-extrabold">{live.game.title}</p>
            <p className="mt-3 text-lg text-white/60">
              {!live.licenseActive
                ? "Lisans süresi dolmuş."
                : running
                  ? "Oyun motoru bağlandığında oyun burada görünecek."
                  : "Oturum durduruldu."}
            </p>
          </div>
        </div>
      )}
    </main>
  );
}
