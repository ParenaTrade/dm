import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSession, normalizeEmail } from "@/lib/auth";
import { clientIp, jsonError } from "@/lib/http";
import { hashPassword, verifyPassword } from "@/lib/password";
import { enforce, resetRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Kullanıcı yokken de aynı işlem süresini harcamak için sahte özet
const DUMMY_HASH = hashPassword("zamanlama-korumasi");

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonError("Geçersiz istek");
  }

  const email = normalizeEmail(String(body.email ?? ""));
  const password = String(body.password ?? "");
  if (!email || !password) return jsonError("E-posta ve şifre gerekli");

  const ip = clientIp(request);
  const limitedPair = await enforce(request, "login", `${ip}:${email}`);
  if (limitedPair) return limitedPair;
  const limitedIp = await enforce(request, "loginIp", ip);
  if (limitedIp) return limitedIp;

  const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const user = rows[0];
  const valid = verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) return jsonError("E-posta veya şifre hatalı", 401);

  await resetRateLimit(`login:${ip}:${email}`);
  await createSession(user.id);
  return Response.json({
    ok: true,
    user: { id: user.id, name: user.name, email: user.email, emailVerified: Boolean(user.emailVerifiedAt) },
  });
}
