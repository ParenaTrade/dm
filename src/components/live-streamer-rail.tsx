"use client";

import { useState } from "react";
import { AvatarBubble, LiveBadge } from "@/components/brand";

export type RailStreamer = {
  id: string;
  handle: string;
  gameTitle: string;
  /** null: kaynaktan geçerli bir sayı yok (hiç alınmadı ya da çok eski). */
  viewers: number | null;
  viewersUpdatedAt: string | null;
  accent: string;
  avatarUrl: string | null;
};

/** Bir grubun, görünür alanı her zaman doldurması için en az kaç kart içereceği. */
const MIN_ITEMS = 14;
/** Kart başına akış süresi (sn). Büyük = daha yavaş. */
const SECONDS_PER_ITEM = 4.2;

const numberFormat = new Intl.NumberFormat("tr-TR");

function liveUrl(handle: string) {
  return `https://www.tiktok.com/@${encodeURIComponent(handle.replace(/^@/, "").trim())}/live`;
}

function Avatar({ streamer }: { streamer: RailStreamer }) {
  const [failed, setFailed] = useState(false);
  if (!streamer.avatarUrl || failed) {
    return <AvatarBubble name={streamer.handle} accent={streamer.accent} size={38} />;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- harici profil görseli; yüklenemezse baş harfli yedeğe düşer
    <img
      src={streamer.avatarUrl}
      alt=""
      width={38}
      height={38}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-[38px] w-[38px] shrink-0 rounded-full border border-white/15 object-cover"
      style={{ background: streamer.accent }}
    />
  );
}

function StreamerCard({ streamer, hidden, offset }: { streamer: RailStreamer; hidden: boolean; offset: number }) {
  return (
    // Sabit yükseklik (h-14 + pb-3): iki kopya tam aynı boyda olur, döngü sıçramaz.
    <div className="pb-3" style={{ transform: offset ? `translateX(${offset}px)` : undefined }}>
      <a
        href={liveUrl(streamer.handle)}
        target="_blank"
        rel="noopener noreferrer"
        tabIndex={hidden ? -1 : 0}
        aria-label={`@${streamer.handle} canlı yayınını TikTok'ta aç`}
        className="pointer-events-auto flex h-14 items-center gap-2.5 rounded-full border border-white/10 bg-[#0f0d17]/85 p-1.5 pr-4 backdrop-blur transition hover:border-[#ff5f8a]/50 hover:bg-[#170f1c]/95"
      >
        <span className="relative shrink-0">
          <Avatar streamer={streamer} />
          <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 scale-90">
            <LiveBadge />
          </span>
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[0.75rem] font-semibold text-white/85">@{streamer.handle}</span>
          <span className="flex items-center gap-1 text-[0.66rem] text-white/45">
            <svg viewBox="0 0 24 24" className="h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            <span className="tabular-nums text-white/70">{streamer.viewers === null ? "—" : numberFormat.format(streamer.viewers)}</span>
            {streamer.gameTitle && <span className="truncate">· {streamer.gameTitle}</span>}
          </span>
        </span>
      </a>
    </div>
  );
}

/**
 * Dikey, sonsuz yayıncı akışı. `down`: yukarıdan aşağıya, `up`: aşağıdan yukarıya.
 * Kesintisizlik: aynı grup iki kez art arda dizilir ve iz tam bir grup boyu (%50) kayar; başlangıç ve bitiş
 * kareleri birebir aynıdır. Fare üzerine gelince akış durur (tıklamayı kolaylaştırmak için).
 */
export function LiveStreamerRail({
  streamers,
  direction,
  side,
}: {
  streamers: RailStreamer[];
  direction: "up" | "down";
  side: "left" | "right";
}) {
  if (streamers.length === 0) return null;

  const items = Array.from({ length: Math.max(MIN_ITEMS, streamers.length) }, (_, i) => streamers[i % streamers.length]);
  const duration = Math.round(items.length * SECONDS_PER_ITEM);
  const zigzag = side === "left" ? 22 : -22;

  return (
    <div
      className={`pointer-events-none absolute inset-y-0 hidden w-64 overflow-hidden xl:block ${side === "left" ? "left-0 pl-2" : "right-0 pr-2"}`}
      style={{
        maskImage: "linear-gradient(to bottom, transparent 0, #000 12%, #000 88%, transparent 100%)",
        WebkitMaskImage: "linear-gradient(to bottom, transparent 0, #000 12%, #000 88%, transparent 100%)",
      }}
      aria-label="Şu an canlı yayıncılar"
    >
      <div
        className={`streamer-rail-track ${direction === "down" ? "streamer-rail-down" : "streamer-rail-up"}`}
        style={{ animationDuration: `${duration}s` }}
      >
        {[0, 1].map((copy) => (
          <div key={copy} aria-hidden={copy === 1 ? true : undefined}>
            {items.map((streamer, index) => (
              <StreamerCard
                key={`${streamer.id}-${index}`}
                streamer={streamer}
                hidden={copy === 1}
                offset={index % 2 === 0 ? 0 : zigzag}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
