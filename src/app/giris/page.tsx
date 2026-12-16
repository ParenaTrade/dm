import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AuthForm } from "@/components/auth-form";
import { LiveBadge } from "@/components/brand";

export const dynamic = "force-dynamic";

export const metadata = { title: "Giriş yap — TikMax" };

const PERKS = [
  "Ücretsiz oyunlarla hemen başla",
  "E-postanı doğrula, 7 günlük denemeyi başlat",
  "Maxi Widget paneli ve yayın linki",
  "Davet kodunla her arkadaşına +7 gün",
];

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const user = await getCurrentUser().catch(() => null);
  const { next } = await searchParams;
  if (user) redirect(next && next.startsWith("/") ? next : "/hesap");

  return (
    <main className="starfield min-h-[80vh] py-12">
      <div className="mx-auto grid w-full max-w-5xl gap-8 px-4 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:items-center">
        <div>
          <span className="chip"><LiveBadge label="YENİ" /> TikTok yayınların için oyunlar</span>
          <h1 className="mt-4 text-balance text-4xl font-extrabold leading-[1.04] tracking-tight text-white">
            TikTok yayınını <span className="gradient-text">oyuna çevir</span>
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-white/50">
            Hesabına giriş yap, oyunlarını aç, yayın linkini kopyala. Yorumlar, beğeniler ve hediyeler anında
            TikTok yayınında görünür.
          </p>
          <ul className="mt-6 space-y-2.5">
            {PERKS.map((perk) => (
              <li key={perk} className="flex items-center gap-2.5 text-[0.86rem] text-white/60">
                <span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-400/15 text-[0.6rem] text-emerald-300">✓</span>
                {perk}
              </li>
            ))}
          </ul>
          <div className="mt-7 flex flex-wrap gap-2 text-[0.72rem] text-white/40">
            <Link href="/oyunlar" className="chip hover:text-white">🎮 Oyunları gez</Link>
            <Link href="/fiyatlar" className="chip hover:text-white">💳 Fiyatlar</Link>
            <Link href="/destek" className="chip hover:text-white">💬 WhatsApp destek</Link>
          </div>
        </div>
        <div>
          <AuthForm nextPath={next && next.startsWith("/") ? next : "/hesap"} />
          <p className="mt-4 text-center text-[0.7rem] leading-relaxed text-white/30">
            Devam ederek TikMax&apos;in bağımsız bir üçüncü taraf yazılımı olduğunu kabul edersin. Kart bilgileri
            hiçbir zaman sunucularımızda saklanmaz.
          </p>
        </div>
      </div>
    </main>
  );
}
