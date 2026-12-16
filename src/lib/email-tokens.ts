import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { emailTokens, users, type User } from "@/db/schema";
import { randomUrlToken, sha256Hex } from "@/lib/hash";
import { sendMail, type MailResult } from "@/lib/mailer";
import { changeEmailTemplate, resetPasswordTemplate, verifyEmailTemplate } from "@/lib/email-templates";
import { canonicalEmail } from "@/lib/auth";

export type TokenPurpose = "verify_email" | "reset_password" | "change_email";

const TTL_MS: Record<TokenPurpose, number> = {
  verify_email: 24 * 3600_000,
  reset_password: 3600_000,
  change_email: 24 * 3600_000,
};

/** Yeni token üretir (ham hâli döner, DB'de yalnızca SHA-256 özeti kalır). */
export async function createEmailToken(userId: string, purpose: TokenPurpose, newEmail?: string): Promise<string> {
  const raw = randomUrlToken(32);
  // Aynı amaçla bekleyen eski tokenları geçersiz kıl
  await db
    .update(emailTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(emailTokens.userId, userId), eq(emailTokens.purpose, purpose), isNull(emailTokens.usedAt)));
  await db.insert(emailTokens).values({
    userId,
    purpose,
    tokenHash: sha256Hex(raw),
    newEmail: newEmail ?? null,
    expiresAt: new Date(Date.now() + TTL_MS[purpose]),
  });
  return raw;
}

export type ConsumeResult =
  | { ok: true; userId: string; newEmail: string | null }
  | { ok: false; reason: "invalid" | "expired" | "used" };

/** Tokenı tek kullanımlık olarak tüketir (atomik güncelleme: iki istek aynı anda gelse biri kazanır). */
export async function consumeEmailToken(raw: string, purpose: TokenPurpose): Promise<ConsumeResult> {
  if (!raw || raw.length < 20) return { ok: false, reason: "invalid" };
  const hash = sha256Hex(raw);
  const rows = await db
    .select()
    .from(emailTokens)
    .where(and(eq(emailTokens.tokenHash, hash), eq(emailTokens.purpose, purpose)))
    .limit(1);
  const token = rows[0];
  if (!token) return { ok: false, reason: "invalid" };
  if (token.usedAt) return { ok: false, reason: "used" };
  if (token.expiresAt.getTime() < Date.now()) return { ok: false, reason: "expired" };

  const claimed = await db
    .update(emailTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(emailTokens.id, token.id), isNull(emailTokens.usedAt), gt(emailTokens.expiresAt, new Date())))
    .returning({ id: emailTokens.id });
  if (!claimed[0]) return { ok: false, reason: "used" };
  return { ok: true, userId: token.userId, newEmail: token.newEmail };
}

export async function sendVerificationEmail(user: Pick<User, "id" | "name" | "email">, baseUrl: string): Promise<MailResult> {
  const raw = await createEmailToken(user.id, "verify_email");
  const mail = verifyEmailTemplate(user.name, `${baseUrl}/dogrula?token=${raw}`);
  return sendMail({ to: user.email, ...mail });
}

export async function sendResetEmail(user: Pick<User, "id" | "name" | "email">, baseUrl: string): Promise<MailResult> {
  const raw = await createEmailToken(user.id, "reset_password");
  const mail = resetPasswordTemplate(user.name, `${baseUrl}/sifre-sifirla?token=${raw}`);
  return sendMail({ to: user.email, ...mail });
}

export async function sendChangeEmail(user: Pick<User, "id" | "name">, newEmail: string, baseUrl: string): Promise<MailResult> {
  const raw = await createEmailToken(user.id, "change_email", newEmail);
  const mail = changeEmailTemplate(user.name, `${baseUrl}/dogrula?token=${raw}&type=change`);
  return sendMail({ to: newEmail, ...mail });
}

export async function markVerified(userId: string): Promise<void> {
  await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, userId));
}

export async function applyEmailChange(userId: string, newEmail: string): Promise<boolean> {
  try {
    await db
      .update(users)
      .set({ email: newEmail, emailCanonical: canonicalEmail(newEmail), emailVerifiedAt: new Date() })
      .where(eq(users.id, userId));
    return true;
  } catch {
    return false; // başka hesap aynı e-postayı almış olabilir (unique ihlali)
  }
}
