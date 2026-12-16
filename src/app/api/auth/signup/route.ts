import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { canonicalEmail, createSession, normalizeEmail } from "@/lib/auth";
import { EMAIL_RE, jsonError } from "@/lib/http";
import { isUniqueViolation } from "@/lib/pg-errors";
import { hashPassword, referralCode } from "@/lib/password";
import { enforce } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const limited = await enforce(request, "signup");
  if (limited) return limited;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonError("Geçersiz istek");
  }

  const name = String(body.name ?? "").trim();
  const email = normalizeEmail(String(body.email ?? ""));
  const password = String(body.password ?? "");
  const tiktokUsername = String(body.tiktokUsername ?? "").replace(/^@/, "").trim();
  const referredByRaw = String(body.referredBy ?? "").trim().toUpperCase();

  if (name.length < 2) return jsonError("Ad soyad en az 2 karakter olmalı");
  if (!EMAIL_RE.test(email)) return jsonError("Geçerli bir e-posta gir");
  if (password.length < 8) return jsonError("Şifre en az 8 karakter olmalı");

  // Geçersiz ya da kendine ait davet kodu sessizce yok sayılır
  let referredBy: string | null = null;
  if (referredByRaw) {
    const inviter = await db.select({ id: users.id, canonical: users.emailCanonical }).from(users).where(eq(users.referralCode, referredByRaw)).limit(1);
    if (inviter[0] && inviter[0].canonical !== canonicalEmail(email)) referredBy = referredByRaw;
  }

  let created: { id: string; name: string; email: string } | null = null;
  for (let attempt = 0; attempt < 5 && !created; attempt += 1) {
    try {
      const inserted = await db
        .insert(users)
        .values({
          email,
          emailCanonical: canonicalEmail(email),
          emailVerifiedAt: new Date(), // e-posta doğrulaması kullanılmıyor
          name,
          passwordHash: hashPassword(password),
          tiktokUsername: tiktokUsername || null,
          referralCode: referralCode(name),
          referredBy,
        })
        .returning({ id: users.id, name: users.name, email: users.email });
      created = inserted[0];
    } catch (error) {
      if (isUniqueViolation(error, "email")) {
        return jsonError("Bu e-posta ile bir hesap var. Giriş yapmayı dene.", 409);
      }
      if (isUniqueViolation(error, "referral")) continue; // davet kodu çakıştı, yenisini üret
      throw error;
    }
  }
  if (!created) return jsonError("Hesap oluşturulamadı, tekrar dene.", 500);

  await createSession(created.id);
  return Response.json({ ok: true, user: created });
}
