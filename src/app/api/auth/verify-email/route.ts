import { applyEmailChange, consumeEmailToken, markVerified } from "@/lib/email-tokens";
import { jsonError } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Doğrulama bağlantısındaki token'ı tüketir (sayfa istemci tarafında POST eder; GET'i mail tarayıcıları yakmasın). */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { token?: string; type?: string };
  const token = String(body.token ?? "");
  const isChange = body.type === "change";

  const result = await consumeEmailToken(token, isChange ? "change_email" : "verify_email");
  if (!result.ok) {
    const message =
      result.reason === "expired"
        ? "Bağlantının süresi dolmuş. Yeni bir doğrulama e-postası iste."
        : result.reason === "used"
          ? "Bu bağlantı daha önce kullanılmış."
          : "Geçersiz doğrulama bağlantısı.";
    return jsonError(message, 400, { reason: result.reason });
  }

  if (isChange) {
    if (!result.newEmail || !(await applyEmailChange(result.userId, result.newEmail))) {
      return jsonError("Bu e-posta başka bir hesapta kullanılıyor.", 409);
    }
  } else {
    await markVerified(result.userId);
  }
  return Response.json({ ok: true });
}
