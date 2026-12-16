import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { revokeSessions } from "@/lib/auth";
import { consumeEmailToken } from "@/lib/email-tokens";
import { jsonError } from "@/lib/http";
import { hashPassword } from "@/lib/password";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { token?: string; password?: string };
  const password = String(body.password ?? "");
  if (password.length < 8) return jsonError("Şifre en az 8 karakter olmalı");

  const result = await consumeEmailToken(String(body.token ?? ""), "reset_password");
  if (!result.ok) {
    return jsonError(
      result.reason === "expired" ? "Bağlantının süresi dolmuş. Yeniden iste." : "Geçersiz ya da kullanılmış bağlantı.",
      400,
      { reason: result.reason },
    );
  }

  await db.update(users).set({ passwordHash: hashPassword(password) }).where(eq(users.id, result.userId));
  await revokeSessions(result.userId); // tüm oturumlar kapanır
  return Response.json({ ok: true });
}
