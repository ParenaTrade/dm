import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { liveFeedStatus, liveStreamers } from "@/db/schema";
import type { RailStreamer } from "@/components/live-streamer-rail";
import { MAX_AGE_MS, STALE_MS, type FeedSnapshot } from "@/lib/viewer-feed-shared";

const FEED_ID = "viewers";
const TIMEOUT_MS = 5_000;

function refreshSeconds() {
  const n = Number(process.env.VIEWER_REFRESH_SECONDS);
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), 60) : 20;
}

const normalize = (handle: string) => handle.replace(/^@/, "").trim().toLowerCase();

type FeedItem = { viewers: number; isLive: boolean };

/** Beklenen yanıt: { "streamers": [{ "handle": "...", "viewers": 12, "isLive": true }] } */
function parseFeed(body: unknown): Map<string, FeedItem> {
  const list = (body as { streamers?: unknown } | null)?.streamers;
  if (!Array.isArray(list)) throw new Error("Geçersiz yanıt: 'streamers' dizisi yok");
  const out = new Map<string, FeedItem>();
  for (const raw of list) {
    const { handle, viewers, isLive } = (raw ?? {}) as Record<string, unknown>;
    if (typeof handle !== "string") continue;
    const live = isLive !== false;
    const valid = typeof viewers === "number" && Number.isInteger(viewers) && viewers >= 0 && viewers <= 2_000_000_000;
    // Yayın kapandıysa sayı gerekmez; açıksa geçersiz sayı eski değerin üzerine yazılmaz.
    if (live && !valid) continue;
    out.set(normalize(handle), { viewers: live ? (viewers as number) : 0, isLive: live });
  }
  return out;
}

/**
 * Süre dolduysa kaynaktan yeni sayıları çeker. Sıra hakkı veritabanında atomik alınır:
 * kaç ziyaretçi ya da sunucu örneği olursa olsun aralık başına tek API isteği gider.
 * Hata olursa son geçerli sayılara dokunulmaz.
 */
export async function refreshViewersIfDue(): Promise<void> {
  const url = process.env.VIEWER_API_URL?.trim();
  if (!url) return;

  const claim = await db.execute(sql`
    insert into live_feed_status (id, last_attempt_at) values (${FEED_ID}, now())
    on conflict (id) do update set last_attempt_at = now()
    where live_feed_status.last_attempt_at is null
       or live_feed_status.last_attempt_at <= now() - make_interval(secs => ${refreshSeconds()})
    returning id`);
  if (claim.rows.length === 0) return;

  try {
    const rows = await db.select({ id: liveStreamers.id, handle: liveStreamers.handle }).from(liveStreamers);
    if (rows.length === 0) return;

    const target = new URL(url);
    target.searchParams.set("handles", rows.map((r) => normalize(r.handle)).join(","));
    const key = process.env.VIEWER_API_KEY?.trim();
    const response = await fetch(target, {
      headers: key ? { authorization: `Bearer ${key}` } : {},
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const feed = parseFeed(await response.json());
    if (!rows.some((r) => feed.has(normalize(r.handle)))) throw new Error("Yanıtta eşleşen yayıncı yok");

    const now = new Date();
    await db.transaction(async (tx) => {
      for (const row of rows) {
        const item = feed.get(normalize(row.handle));
        if (!item) continue;
        await tx.update(liveStreamers).set({ ...item, viewersUpdatedAt: now }).where(eq(liveStreamers.id, row.id));
      }
      await tx.update(liveFeedStatus).set({ lastSuccessAt: now, lastError: null }).where(eq(liveFeedStatus.id, FEED_ID));
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Bilinmeyen hata";
    console.error("[viewer-feed]", message);
    await db.update(liveFeedStatus).set({ lastError: message.slice(0, 200) }).where(eq(liveFeedStatus.id, FEED_ID));
  }
}

/** Veritabanındaki son durum (dış API çağrısı yapmaz). */
export async function getFeedSnapshot(): Promise<FeedSnapshot> {
  const [rows, [state]] = await Promise.all([
    db.select().from(liveStreamers).where(eq(liveStreamers.isLive, true)).orderBy(asc(liveStreamers.sortOrder)),
    db.select().from(liveFeedStatus).where(eq(liveFeedStatus.id, FEED_ID)),
  ]);
  const now = Date.now();
  const fresh = state?.lastSuccessAt && !state.lastError && now - state.lastSuccessAt.getTime() <= STALE_MS;
  const streamers: RailStreamer[] = rows.map((s) => {
    const usable = s.viewersUpdatedAt && now - s.viewersUpdatedAt.getTime() <= MAX_AGE_MS;
    return {
      id: s.id,
      handle: s.handle,
      gameTitle: s.gameTitle,
      accent: s.accent,
      // Yalnızca https görsel adresleri; yoksa kartta baş harfli yedek görsel çıkar.
      avatarUrl: s.avatarUrl && /^https:\/\//i.test(s.avatarUrl) ? s.avatarUrl : null,
      viewers: usable ? s.viewers : null,
      viewersUpdatedAt: usable ? s.viewersUpdatedAt!.toISOString() : null,
    };
  });
  return {
    status: !process.env.VIEWER_API_URL?.trim() ? "off" : fresh ? "ok" : "stale",
    streamers,
  };
}
