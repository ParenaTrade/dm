import { CoverImage } from "@/components/cover-image";
import Link from "next/link";
import type { Game } from "@/db/schema";
import { formatNumber } from "@/lib/format";

const GRADIENTS = [
  "linear-gradient(160deg,#ff7a56 0%,#ff2d5e 42%,#3c0f2c 100%)",
  "linear-gradient(160deg,#6ee7ff 0%,#4f46e5 45%,#170d33 100%)",
  "linear-gradient(160deg,#fcd34d 0%,#f97316 45%,#2a1006 100%)",
  "linear-gradient(160deg,#86efac 0%,#0ea5e9 45%,#07212b 100%)",
  "linear-gradient(160deg,#f9a8d4 0%,#a855f7 45%,#1e0b2f 100%)",
];

export function GameCover({
  game,
  index = 0,
  className = "",
}: {
  game: Game;
  index?: number;
  className?: string;
}) {
  const fallback = (
    <div
      className={`relative overflow-hidden ${className}`}
      style={{ background: GRADIENTS[index % GRADIENTS.length] }}
    >
      <div className="absolute inset-0 opacity-30 mix-blend-overlay [background-image:radial-gradient(circle_at_20%_20%,white,transparent_45%),radial-gradient(circle_at_80%_70%,white,transparent_40%)]" />
      <div className="absolute inset-x-0 bottom-0 flex flex-col justify-end bg-gradient-to-t from-[#07060b] via-[#07060b]/50 to-transparent p-3 pb-4">
        <p className="text-balance text-[0.95rem] font-extrabold uppercase leading-tight tracking-tight text-white drop-shadow">
          {game.title}
        </p>
      </div>
    </div>
  );

  if (game.coverUrl) {
    return (
      <div className={`relative overflow-hidden ${className}`}>
        <CoverImage
          src={game.coverUrl}
          alt={`${game.title} oyun kapağı`}
          sizes="(max-width: 768px) 45vw, 220px"
          className="object-cover transition duration-500 group-hover:scale-[1.06]"
          fallback={fallback}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#07060b] via-[#07060b]/25 to-transparent" />
      </div>
    );
  }

  return fallback;
}

export function GameCard({ game, index = 0 }: { game: Game; index?: number }) {
  return (
    <article className="group card card-hover overflow-hidden">
      <Link href={`/oyunlar/${game.slug}`} className="block">
        <div className="relative">
          <GameCover game={game} index={index} className="aspect-[9/13] w-full" />
          <span className="absolute left-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-lg border border-white/25 bg-black/45 text-[0.65rem] backdrop-blur">
            {game.isFree ? "✓" : "🔒"}
          </span>
          {game.badge && (
            <span className="absolute right-2.5 top-2.5 rounded-full bg-white px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wide text-[#101018]">
              {game.badge}
            </span>
          )}
          {game.isFree && (
            <span className="absolute right-2.5 top-2.5 rounded-full bg-emerald-400 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wide text-emerald-950">
              Ücretsiz
            </span>
          )}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0b0912] via-[#0b0912]/85 to-transparent px-3 pb-3 pt-8">
            <h3 className="text-[0.92rem] font-bold leading-tight text-white">{game.title}</h3>
            <p className="mt-0.5 line-clamp-1 text-[0.72rem] text-white/50">{game.subtitle}</p>
          </div>
        </div>
      </Link>
      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <span className="text-[0.68rem] text-white/40">{formatNumber(game.playerCount)} oyuncu</span>
        <Link
          href={`/oyunlar/${game.slug}`}
          className="rounded-full bg-white/10 px-3 py-1 text-[0.7rem] font-semibold text-white transition hover:bg-[#ff2d5e]"
        >
          İncele
        </Link>
      </div>
    </article>
  );
}
