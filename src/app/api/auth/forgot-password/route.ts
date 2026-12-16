import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { normalizeEmail } from "@/lib/auth";
import { sendResetEmail } from "@/lib/email-tokens";
import { clientIp, EMAIL_RE, jsonError, siteUrl } from "@/lib/http";
import { enforce } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Hesap var ya da yok: HER DURUMDA aynı yanıt döner (hesap varlığı sızmasın). */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { email?: string };
  const email = normalizeEmail(String(body.email ?? ""));
  if (!EMAIL_RE.test(email)) return jsonError("Geçerli bir e-posta gir");

  const limited = await enforce(request, "forgot", `${clientIp(request)}:${email}`);
  if (limited) return limited;

  const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (rows[0]) await sendResetEmail(rows[0], siteUrl(request));

  return Response.json({ ok: true, message: "Bu e-posta kayıtlıysa şifre sıfırlama bağlantısı gönderildi." });
}
