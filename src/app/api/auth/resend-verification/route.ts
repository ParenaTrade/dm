import { getCurrentUser } from "@/lib/auth";
import { sendVerificationEmail } from "@/lib/email-tokens";
import { jsonError, siteUrl } from "@/lib/http";
import { enforce } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Giriş gerekli", 401);
  if (user.emailVerifiedAt) return Response.json({ ok: true, alreadyVerified: true });

  const limited = await enforce(request, "resend", user.id);
  if (limited) return limited;

  const mail = await sendVerificationEmail(user, siteUrl(request));
  if (!mail.ok) return jsonError("Doğrulama e-postası gönderilemedi. Biraz sonra tekrar dene.", 502);
  return Response.json({ ok: true });
}
