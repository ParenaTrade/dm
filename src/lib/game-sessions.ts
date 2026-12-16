import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { gameSessions, games, libraryItems, type GameSession } from "@/db/schema";
import { getActiveSubscription, isLicenseActive } from "@/lib/account";
import { randomToken } from "@/lib/password";
import { siteUrl } from "@/lib/http";

/** Plan başına bir lisansta açılabilecek oturum sayısı (TikBox: game_licenses.session_limit). */
export function sessionLimitFor(planSlug: string | null | undefined): number {
  const override = Number(process.env.GAME_SESSION_LIMIT);
  if (Number.isFinite(override) && override > 0) return Math.floor(override);
  return planSlug === "ajans" ? 5 : 1;
}

export const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

/** Oyun motoru adresi (isteğe bağlı). Tanımlı değilse /live sayfası bekleme ekranı gösterir. */
export function engineBaseUrl(): string | null {
  const raw = process.env.GAME_ENGINE_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.hostname === "localhost" ? url.toString().replace(/\/+$/, "") : null;
  } catch {
    return null;
  }
}

export function liveUrl(token: string, request?: Request): string {
  return `${siteUrl(request)}/live/${token}`;
}

export function engineUrlFor(gameSlug: string, token: string): string | null {
  const base = engineBaseUrl();
  return base ? `${base}/${encodeURIComponent(gameSlug)}?session=${encodeURIComponent(token)}` : null;
}

export async function listSessions(userId: string): Promise<GameSession[]> {
  return db.select().from(gameSessions).where(eq(gameSessions.userId, userId)).orderBy(asc(gameSessions.createdAt));
}

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string; status: number };

async function ownedLicense(userId: string, libraryItemId: string) {
  const rows = await db
    .select({ item: libraryItems, game: games })
    .from(libraryItems)
    .innerJoin(games, eq(games.id, libraryItems.gameId))
    .where(and(eq(libraryItems.id, libraryItemId), eq(libraryItems.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function createSession(userId: string, libraryItemId: string, label?: string): Promise<Result<{ session: GameSession }>> {
  const row = await ownedLicense(userId, libraryItemId);
  if (!row) return { ok: false, error: "Lisans bulunamadı", status: 404 };
  if (!isLicenseActive(row.item, row.game)) return { ok: false, error: "Lisansın süresi dolmuş", status: 403 };

  const subscription = await getActiveSubscription(userId);
  const limit = sessionLimitFor(subscription?.planSlug);

  return db.transaction(async (tx) => {
    // Aynı lisans için eşzamanlı oluşturmayı sıraya sok (sınır aşımını önler).
    await tx.execute(sql`select 1 from library_items where id = ${libraryItemId} for update`);
    const [{ n }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(gameSessions)
      .where(eq(gameSessions.libraryItemId, libraryItemId));
    if (n >= limit) {
      return { ok: false as const, error: `Bu lisansta en fazla ${limit} oturum açabilirsin`, status: 409 };
    }
    const cleanLabel = (label ?? "").trim().slice(0, 40) || `Oturum ${n + 1}`;
    const [session] = await tx
      .insert(gameSessions)
      .values({ libraryItemId, userId, gameId: row.game.id, label: cleanLabel, token: randomToken(18) })
      .returning();
    return { ok: true as const, session };
  });
}

export async function setSessionStatus(userId: string, sessionId: string, status: "running" | "stopped"): Promise<Result<{ session: GameSession }>> {
  const rows = await db
    .select({ session: gameSessions, item: libraryItems, game: games })
    .from(gameSessions)
    .innerJoin(libraryItems, eq(libraryItems.id, gameSessions.libraryItemId))
    .innerJoin(games, eq(games.id, gameSessions.gameId))
    .where(and(eq(gameSessions.id, sessionId), eq(gameSessions.userId, userId)))
    .limit(1);
  const row = rows[0];
  if (!row) return { ok: false, error: "Oturum bulunamadı", status: 404 };
  if (status === "running" && !isLicenseActive(row.item, row.game)) {
    return { ok: false, error: "Lisansın süresi dolmuş, oturum başlatılamaz", status: 403 };
  }
  const now = new Date();
  const [session] = await db
    .update(gameSessions)
    .set(status === "running" ? { status, startedAt: now } : { status, stoppedAt: now })
    .where(eq(gameSessions.id, sessionId))
    .returning();
  return { ok: true, session };
}

export async function deleteSession(userId: string, sessionId: string): Promise<boolean> {
  const rows = await db
    .delete(gameSessions)
    .where(and(eq(gameSessions.id, sessionId), eq(gameSessions.userId, userId)))
    .returning({ id: gameSessions.id });
  return rows.length > 0;
}

/** Herkese açık yayın sayfası için: token → oturum + oyun + lisans geçerliliği. */
export async function getLiveSession(token: string) {
  if (!TOKEN_RE.test(token)) return null;
  const rows = await db
    .select({ session: gameSessions, game: games, item: libraryItems })
    .from(gameSessions)
    .innerJoin(games, eq(games.id, gameSessions.gameId))
    .innerJoin(libraryItems, eq(libraryItems.id, gameSessions.libraryItemId))
    .where(eq(gameSessions.token, token))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return { ...row, licenseActive: isLicenseActive(row.item, row.game) };
}
