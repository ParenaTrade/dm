import { cookies } from "next/headers";
import { and, eq, gt, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users, type User } from "@/db/schema";
import { sha256Hex } from "@/lib/hash";
import { randomToken, referralCode as makeReferralCode } from "@/lib/password";

export const SESSION_COOKIE = "tikmax_session";
const SESSION_DAYS = 30;

/** Çerezde ham token, veritabanında yalnızca SHA-256 özeti saklanır. */
export async function createSession(userId: string): Promise<string> {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  // Bu kullanıcıya ait süresi dolmuş oturumları temizle
  await db.delete(sessions).where(and(eq(sessions.userId, userId), lt(sessions.expiresAt, new Date())));
  await db.insert(sessions).values({ token: sha256Hex(token), userId, expiresAt });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
  });
  return token;
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await db.delete(sessions).where(eq(sessions.token, sha256Hex(token)));
  }
  jar.delete(SESSION_COOKIE);
}

/** Kullanıcının tüm oturumlarını siler; keepToken verilirse o oturum kalır. */
export async function revokeSessions(userId: string, keepRawToken?: string): Promise<void> {
  if (keepRawToken) {
    await db
      .delete(sessions)
      .where(and(eq(sessions.userId, userId), ne(sessions.token, sha256Hex(keepRawToken))));
  } else {
    await db.delete(sessions).where(eq(sessions.userId, userId));
  }
}

export async function currentRawToken(): Promise<string | undefined> {
  const jar = await cookies();
  return jar.get(SESSION_COOKIE)?.value;
}

export async function getCurrentUser(): Promise<User | null> {
  const token = await currentRawToken();
  if (!token) return null;
  const rows = await db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.token, sha256Hex(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  const user = rows[0]?.user;
  // E-posta doğrulaması kullanılmıyor: eski/doğrulanmamış kayıtlar da doğrulanmış sayılır.
  return user ? { ...user, emailVerifiedAt: user.emailVerifiedAt ?? user.createdAt } : null;
}

/** Yönetici: rolü 'admin' olan kullanıcı. */
export async function getAdminUser(): Promise<User | null> {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return null;
  return user;
}

export function newReferralCode(name: string): string {
  return makeReferralCode(name);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Gmail/Googlemail için "." ve "+etiket" farklarını yok sayar; diğerlerinde yalnızca "+etiket". */
export function canonicalEmail(email: string): string {
  const [localRaw, domainRaw = ""] = normalizeEmail(email).split("@");
  const domain = domainRaw === "googlemail.com" ? "gmail.com" : domainRaw;
  let local = localRaw.split("+")[0];
  if (domain === "gmail.com") local = local.replace(/\./g, "");
  return `${local}@${domain}`;
}
