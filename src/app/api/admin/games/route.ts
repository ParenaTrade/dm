import { eq } from "drizzle-orm";
import { db } from "@/db";
import { games } from "@/db/schema";
import { count } from "drizzle-orm";
import { libraryItems } from "@/db/schema";
import { audit } from "@/lib/audit";
import { getAdminUser } from "@/lib/auth";
import { clientIp } from "@/lib/http";

export const dynamic = "force-dynamic";

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export async function POST(request: Request) {
  const admin = await getAdminUser();
  if (!admin) return Response.json({ ok: false, error: "Yetkisiz" }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const title = String(body.title ?? "").trim();
  const subtitle = String(body.subtitle ?? "").trim();
  const description = String(body.description ?? "").trim();
  const category = String(body.category ?? "Arcade").trim() || "Arcade";
  const coverUrl = String(body.coverUrl ?? "").trim();
  const accent = String(body.accent ?? "#ff3d68").trim();
  const isFree = Boolean(body.isFree);

  if (title.length < 2) return Response.json({ ok: false, error: "Oyun adı gerekli" }, { status: 400 });
  if (description.length < 10) {
    return Response.json({ ok: false, error: "Açıklama en az 10 karakter olmalı" }, { status: 400 });
  }

  const baseSlug = slugify(title) || `oyun-${Date.now()}`;
  const existing = await db.select({ id: games.id }).from(games).where(eq(games.slug, baseSlug)).limit(1);
  const slug = existing[0] ? `${baseSlug}-${Date.now().toString(36).slice(-4)}` : baseSlug;

  const inserted = await db
    .insert(games)
    .values({
      slug,
      title,
      subtitle,
      description,
      category,
      coverUrl,
      accent,
      isFree,
      isPublished: Boolean(body.isPublished ?? true),
      featured: Boolean(body.featured ?? false),
      badge: body.badge ? String(body.badge) : null,
      tags: Array.isArray(body.tags) ? (body.tags as string[]).slice(0, 6) : ["Yeni"],
      howToPlay: [
        "Oyunu yayına ekle ve TikTok hesabını bağla.",
        "İzleyicilerden yorumla katılmalarını iste.",
        "Beğeni ve hediyeler oyun içinde etki yaratır.",
      ],
      sortOrder: 100,
    })
    .returning({ id: games.id, slug: games.slug });

  return Response.json({ ok: true, game: inserted[0] });
}

export async function PATCH(request: Request) {
  const admin = await getAdminUser();
  if (!admin) return Response.json({ ok: false, error: "Yetkisiz" }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const id = String(body.id ?? "");
  if (!id) return Response.json({ ok: false, error: "id gerekli" }, { status: 400 });

  const updates: Record<string, boolean | string> = {};
  if (typeof body.isPublished === "boolean") updates.isPublished = body.isPublished;
  if (typeof body.featured === "boolean") updates.featured = body.featured;
  if (typeof body.isFree === "boolean") updates.isFree = body.isFree;
  if (typeof body.title === "string" && body.title.trim()) updates.title = body.title.trim();

  if (Object.keys(updates).length === 0) {
    return Response.json({ ok: false, error: "Güncelleme yok" }, { status: 400 });
  }

  const updated = await db.update(games).set(updates).where(eq(games.id, id)).returning({ id: games.id });
  if (!updated[0]) return Response.json({ ok: false, error: "Oyun bulunamadı" }, { status: 404 });
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  const admin = await getAdminUser();
  if (!admin) return Response.json({ ok: false, error: "Yetkisiz" }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { id?: string };
  if (!body.id) return Response.json({ ok: false, error: "id gerekli" }, { status: 400 });

  // Lisansı olan oyun silinmez (kullanıcı lisansları cascade ile giderdi): arşivlenir (yayından kaldırılır).
  const licensed = await db.select({ n: count() }).from(libraryItems).where(eq(libraryItems.gameId, body.id));
  if ((licensed[0]?.n ?? 0) > 0) {
    await db.update(games).set({ isPublished: false }).where(eq(games.id, body.id));
    await audit({ actorId: admin.id, action: "game.archive", entity: "game", entityId: body.id, ip: clientIp(request) });
    return Response.json({ ok: true, archived: true });
  }
  await db.delete(games).where(eq(games.id, body.id));
  await audit({ actorId: admin.id, action: "game.delete", entity: "game", entityId: body.id, ip: clientIp(request) });
  return Response.json({ ok: true, archived: false });
}
