import { applyEngagementBatch, getEngagement } from "@/lib/engagement";
import { MAX_DELTA, METRICS, type Metric } from "@/lib/engagement-shared";
import { safeEqual, sha256Hex } from "@/lib/hash";
import { clientIp, jsonError } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Herkese açık, salt okunur: ana sayfadaki üç sayaç. Kısa süreli CDN önbelleği veritabanını korur. */
export async function GET() {
  try {
    const snapshot = await getEngagement();
    return Response.json(
      { ok: true, ...snapshot },
      { headers: { "cache-control": "public, s-maxage=10, stale-while-revalidate=30" } },
    );
  } catch (error) {
    console.error("[api/engagement GET]", error);
    return jsonError("İstatistikler alınamadı", 503);
  }
}

/**
 * Veri girişi — yalnızca doğrulanmış kaynak (oyun motoru / TikTok veri sağlayıcısı) çağırır.
 *   Authorization: Bearer <ENGAGEMENT_INGEST_TOKEN>
 *   { "batchId": "motor-2026-12-17T18:00", "source": "oyun-motoru",
 *     "likes": 1200, "comments": 340, "followers": 18 }      // değerler ARTIŞTIR (delta), toplam değil
 * Token tanımlı değilse uç nokta kapalıdır.
 */
export async function POST(request: Request) {
  const token = process.env.ENGAGEMENT_INGEST_TOKEN?.trim();
  if (!token || token.length < 16) return jsonError("Veri girişi kapalı", 503);

  const limited = await rateLimit(`engagement-ingest:${clientIp(request)}`, 120, 60).catch(() => null);
  if (limited && !limited.ok) return jsonError("Çok fazla istek", 429, { retryAfter: limited.retryAfter });

  const header = request.headers.get("authorization") ?? "";
  const given = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!given || !safeEqual(sha256Hex(given), sha256Hex(token))) return jsonError("Yetkisiz", 401);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonError("Geçersiz JSON");
  }

  const batchId = typeof body.batchId === "string" ? body.batchId.trim() : "";
  const source = typeof body.source === "string" ? body.source.trim() : "";
  if (!/^[A-Za-z0-9_.:+-]{8,100}$/.test(batchId)) return jsonError("batchId 8–100 karakter olmalı (harf, rakam, _ . : + -)");
  if (!/^[A-Za-z0-9_.-]{1,40}$/.test(source)) return jsonError("source geçersiz");

  const delta: Partial<Record<Metric, number>> = {};
  for (const metric of METRICS) {
    const value = body[metric];
    if (value === undefined) continue;
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > MAX_DELTA) {
      return jsonError(`${metric}: 0 ile ${MAX_DELTA} arasında tam sayı olmalı`);
    }
    delta[metric] = value;
  }
  if (Object.keys(delta).length === 0) return jsonError("likes, comments veya followers alanlarından en az biri gerekli");

  try {
    const { applied } = await applyEngagementBatch({ batchId, source, delta });
    return Response.json({ ok: true, applied, ...(await getEngagement()) }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("[api/engagement POST]", error);
    return jsonError("Veri kaydedilemedi", 500);
  }
}
