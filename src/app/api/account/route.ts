import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { libraryItems, subscriptions, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { canonicalEmail, currentRawToken, getCurrentUser, normalizeEmail, revokeSessions } from "@/lib/auth";
import { sendChangeEmail } from "@/lib/email-tokens";
import { clientIp, EMAIL_RE, jsonError, siteUrl } from "@/lib/http";
import { hashPassword, licenseKey, verifyPassword } from "@/lib/password";
import { enforce } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Giriş gerekli", 401);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const name = String(body.name ?? "").trim();
  const email = normalizeEmail(String(body.email ?? user.email));
  const tiktokUsername = String(body.tiktokUsername ?? "").replace(/^@/, "").trim();
  const password = String(body.password ?? "");
  const newPassword = String(body.newPassword ?? "");

  if (name.length < 2) return jsonError("Ad soyad en az 2 karakter olmalı");
  if (!EMAIL_RE.test(email)) return jsonError("Geçerli bir e-posta gir");
  if (newPassword && newPassword.length < 8) return jsonError("Yeni şifre en az 8 karakter olmalı");
  if (newPassword && !verifyPassword(password, user.passwordHash)) return jsonError("Mevcut şifre hatalı");

  let emailChangePending = false;
  if (email !== user.email) {
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing[0] && existing[0].id !== user.id) return jsonError("Bu e-posta başka bir hesapta kullanılıyor", 409);
    // Eski e-posta, YENİ adres doğrulanana kadar geçerli kalır
    const limited = await enforce(request, "resend", `chg:${user.id}`);
    if (limited) return limited;
    const mail = await sendChangeEmail(user, email, siteUrl(request));
    if (!mail.ok) return jsonError("Doğrulama e-postası gönderilemedi, tekrar dene.", 502);
    emailChangePending = true;
  }

  await db
    .update(users)
    .set({
      name,
      tiktokUsername: tiktokUsername || null,
      ...(newPassword ? { passwordHash: hashPassword(newPassword) } : {}),
    })
    .where(eq(users.id, user.id));

  if (newPassword) await revokeSessions(user.id, await currentRawToken()); // diğer oturumlar kapanır
  return Response.json({ ok: true, emailChangePending });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Giriş gerekli", 401);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action ?? "");

  // İptal = yenilememe. Erişim dönem sonuna kadar sürer.
  if (action === "cancel") {
    const subscriptionId = String(body.subscriptionId ?? "");
    const updated = await db
      .update(subscriptions)
      .set({ cancelAtPeriodEnd: true, autoRenew: false })
      .where(and(eq(subscriptions.id, subscriptionId), eq(subscriptions.userId, user.id)))
      .returning({ id: subscriptions.id });
    if (!updated[0]) return jsonError("Abonelik bulunamadı", 404);
    return Response.json({ ok: true });
  }

  // Lisans taşıma: kaynak hesabın E-POSTASI + ŞİFRESİ gerekir. Yalnızca e-postayla taşıma YOKTUR.
  if (action === "transfer") {
    const limited = await enforce(request, "transfer", user.id);
    if (limited) return limited;

    const sourceEmail = normalizeEmail(String(body.email ?? ""));
    const sourcePassword = String(body.password ?? "");
    if (!sourceEmail || !sourcePassword) return jsonError("Kaynak hesabın e-postası ve şifresi gerekli");
    if (sourceEmail === user.email) return jsonError("Lisanslar zaten bu hesapta tanımlı");

    const rows = await db.select().from(users).where(eq(users.email, sourceEmail)).limit(1);
    const source = rows[0];
    // Hesap var/yok bilgisi sızmasın: aynı hata
    if (!source || !verifyPassword(sourcePassword, source.passwordHash)) return jsonError("E-posta veya şifre hatalı", 401);

    const moved = await db.transaction(async (tx) => {
      const subs = await tx.update(subscriptions).set({ userId: user.id }).where(eq(subscriptions.userId, source.id)).returning({ id: subscriptions.id });
      const items = await tx.select().from(libraryItems).where(eq(libraryItems.userId, source.id));
      let count = 0;
      for (const item of items) {
        const inserted = await tx
          .insert(libraryItems)
          .values({ userId: user.id, gameId: item.gameId, licenseKey: licenseKey(), source: "transfer", endsAt: item.endsAt })
          .onConflictDoNothing()
          .returning({ id: libraryItems.id });
        if (inserted[0]) count += 1;
      }
      await tx.delete(libraryItems).where(eq(libraryItems.userId, source.id));
      return subs.length + count;
    });
    await audit({
      actorId: user.id,
      action: "license.transfer",
      entity: "user",
      entityId: source.id,
      meta: { from: source.id, to: user.id, moved, canonical: canonicalEmail(sourceEmail) },
      ip: clientIp(request),
    });
    return Response.json({ ok: true, moved });
  }

  return jsonError("Bilinmeyen işlem");
}
