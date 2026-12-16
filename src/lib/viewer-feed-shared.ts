import type { RailStreamer } from "@/components/live-streamer-rail";

/** Bu süreden uzun başarılı yanıt yoksa veri "gecikmeli" sayılır. */
export const STALE_MS = 90_000;
/** Son geçerli sayı en fazla bu kadar gösterilir. */
export const MAX_AGE_MS = 10 * 60_000;

export type FeedSnapshot = { status: "ok" | "stale" | "off"; streamers: RailStreamer[] };
