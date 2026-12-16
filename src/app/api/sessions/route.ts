import { getCurrentUser } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { createSession, deleteSession, listSessions, liveUrl, setSessionStatus } from "@/lib/game-sessions";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Önce giriş yapmalısın", 401);
  const sessions = await listSessions(user.id);
  return Response.json({ ok: true, sessions: sessions.map((s) => ({ ...s, liveUrl: liveUrl(s.token, request) })) });
}

type Body = { action?: string; libraryItemId?: string; sessionId?: string; label?: string };

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Önce giriş yapmalısın", 401);
  const body = (await request.json().catch(() => ({}))) as Body;

  if (body.action === "create") {
    if (!body.libraryItemId) return jsonError("libraryItemId gerekli");
    const result = await createSession(user.id, body.libraryItemId, body.label);
    if (!result.ok) return jsonError(result.error, result.status);
    return Response.json({ ok: true, session: { ...result.session, liveUrl: liveUrl(result.session.token, request) } });
  }
  if (body.action === "start" || body.action === "stop") {
    if (!body.sessionId) return jsonError("sessionId gerekli");
    const result = await setSessionStatus(user.id, body.sessionId, body.action === "start" ? "running" : "stopped");
    if (!result.ok) return jsonError(result.error, result.status);
    return Response.json({ ok: true, session: result.session });
  }
  if (body.action === "delete") {
    if (!body.sessionId) return jsonError("sessionId gerekli");
    return (await deleteSession(user.id, body.sessionId)) ? Response.json({ ok: true }) : jsonError("Oturum bulunamadı", 404);
  }
  return jsonError("Geçersiz işlem");
}
