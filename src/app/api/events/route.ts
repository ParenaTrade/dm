import { desc } from "drizzle-orm";
import { db } from "@/db";
import { liveEvents } from "@/db/schema";
import { getAdminUser } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { broadcastLiveEvent } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const TYPES = new Set(["comment", "like", "gift", "follow", "join"]);

export async function GET() {
  const rows = await db.select().from(liveEvents).orderBy(desc(liveEvents.createdAt)).limit(12);
  return Response.json({ ok: true, events: rows });
}

/** Yalnızca yönetici yazabilir (girişsiz yazma kapalı: spam ve sahte "canlı" veri riski). */
export async function POST(request: Request) {
  const admin = await getAdminUser();
  if (!admin) return jsonError("Yetkisiz", 403);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const handle = String(body.handle ?? "izleyici").replace(/^@/, "").slice(0, 40);
  const type = TYPES.has(String(body.type)) ? String(body.type) : "comment";
  const message = String(body.message ?? "").slice(0, 140);
  const gameTitle = String(body.gameTitle ?? "").slice(0, 80);

  const inserted = await db.insert(liveEvents).values({ handle, type, message, gameTitle }).returning();
  const broadcast = await broadcastLiveEvent("tikmax-live", { handle, type, message, gameTitle, createdAt: new Date().toISOString() });
  return Response.json({ ok: true, event: inserted[0], broadcast: broadcast.ok });
}
