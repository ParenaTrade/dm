"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { LiveStreamerRail } from "@/components/live-streamer-rail";
import { formatNumber } from "@/lib/format";
import { MAX_AGE_MS, type FeedSnapshot } from "@/lib/viewer-feed-shared";

const POLL_MS = 20_000;
const MAX_BACKOFF_MS = 120_000;

type Feed = Omit<FeedSnapshot, "status"> & { status: FeedSnapshot["status"] | "offline" };

const FeedContext = createContext<Feed>({ status: "off", streamers: [] });

export function LiveFeedProvider({ initial, children }: { initial: FeedSnapshot | null; children: React.ReactNode }) {
  const [feed, setFeed] = useState<Feed>(initial ?? { status: "offline", streamers: [] });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    let busy = false;
    let stopped = false;

    async function poll() {
      clearTimeout(timer);
      // Gizli sekmede istek atılmaz; sekme açılınca hemen yenilenir.
      if (busy || document.hidden) return;
      busy = true;
      try {
        const response = await fetch("/api/streamers", { cache: "no-store", signal: AbortSignal.timeout(10_000) });
        if (!response.ok) throw new Error(String(response.status));
        const data = (await response.json()) as FeedSnapshot;
        failures = 0;
        if (!stopped) setFeed({ status: data.status, streamers: data.streamers });
      } catch {
        failures += 1;
        // Son geçerli liste korunur; çok eskiyen sayılar gizlenir.
        if (!stopped) {
          const limit = Date.now() - MAX_AGE_MS;
          setFeed((previous) => ({
            status: "offline",
            streamers: previous.streamers.map((s) =>
              s.viewersUpdatedAt && Date.parse(s.viewersUpdatedAt) < limit ? { ...s, viewers: null } : s,
            ),
          }));
        }
      }
      busy = false;
      if (!stopped) timer = setTimeout(poll, Math.min(POLL_MS * 2 ** failures, MAX_BACKOFF_MS));
    }

    void poll();
    document.addEventListener("visibilitychange", poll);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, []);

  return <FeedContext.Provider value={feed}>{children}</FeedContext.Provider>;
}

export function LiveCount() {
  const { status, streamers } = useContext(FeedContext);
  const notice =
    status === "offline"
      ? "Bağlantı kesildi, yeniden deneniyor"
      : status === "stale"
        ? "İzleyici verisi gecikmeli"
        : null;
  if (streamers.length === 0 && !notice) return null;
  return (
    <div className="mt-4 flex flex-col items-center gap-1.5">
      {streamers.length > 0 && (
        <p className="fade-up inline-flex items-center gap-2 rounded-full border border-[#ff2d5e]/25 bg-[#ff2d5e]/[0.07] px-3.5 py-1 text-[0.78rem] text-white/65">
          <span className="live-dot" />
          <span>
            Şu an <strong className="gradient-text font-extrabold tabular-nums">{formatNumber(streamers.length)}</strong> yayıncı TikBox ile canlı
          </span>
        </p>
      )}
      <p role="status" className="text-[0.7rem] text-amber-300/80">{notice}</p>
    </div>
  );
}

export function LiveRails() {
  const { streamers } = useContext(FeedContext);
  // Sol/sağ şerit ayrı kümeler: sırayla dağıtılır (çift → sol, tek → sağ).
  return (
    <>
      <LiveStreamerRail streamers={streamers.filter((_, i) => i % 2 === 0)} direction="down" side="left" />
      <LiveStreamerRail streamers={streamers.filter((_, i) => i % 2 === 1)} direction="up" side="right" />
    </>
  );
}

export function ViewerSummary() {
  const { status, streamers } = useContext(FeedContext);
  const known = streamers.filter((s) => s.viewers !== null);
  const total = known.reduce((sum, s) => sum + (s.viewers ?? 0), 0);
  return (
    <p className="text-[0.78rem] text-white/45">
      {known.length === 0 ? (
        "Kurulumda takıldın mı? Destek ekibi yardımcı olur."
      ) : (
        <>
          Yayıncı etkinlik özeti: <strong className="text-white/80">{formatNumber(total)}</strong> izleyici{" "}
          {status === "ok" ? "şu anda TikBox yayınlarını izliyor." : "(son bilinen değer)."}
        </>
      )}
    </p>
  );
}
