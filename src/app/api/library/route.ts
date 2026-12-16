import { eq } from "drizzle-orm";
import { db } from "@/db";
import { games } from "@/db/schema";
import { addGameToLibrary, getActiveSubscription, getGameBySlug, removeGameFromLibrary } from "@/lib/account";
import { getCurrentUser } from "@/lib/auth";
import { jsonError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Önce giriş yapmalısın", 401);

  const body = (await request.json().catch(() => ({}))) as { gameId?: string; slug?: string };
  let game = null as Awaited<ReturnType<typeof getGameBySlug>>;
  if (body.gameId) {
    const rows = await db.select().from(games).where(eq(games.id, body.gameId)).limit(1);
    game = rows[0] ?? null;
  } else if (body.slug) {
    game = await getGameBySlug(body.slug);
  }
  if (!game || !game.isPublished) return jsonError("Oyun bulunamadı", 404);

  const subscription = await getActiveSubscription(user.id);
  const result = await addGameToLibrary(
    user.id,
    game,
    game.isFree ? "free" : subscription?.planSlug === "deneme" ? "trial" : "manual",
  );
  if ("denied" in result && result.denied) {
    return Response.json(
      { ok: false, needPlan: true, error: "Bu oyun için Tam Erişim aboneliği gerekiyor. Fiyatlar sayfasından açabilirsin." },
      { status: 402 },
    );
  }
  return Response.json({ ok: true, added: result.added, gameId: game.id });
}

export async function DELETE(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Önce giriş yapmalısın", 401);
  const body = (await request.json().catch(() => ({}))) as { gameId?: string };
  if (!body.gameId) return jsonError("gameId gerekli");
  await removeGameFromLibrary(user.id, body.gameId);
  return Response.json({ ok: true });
}
