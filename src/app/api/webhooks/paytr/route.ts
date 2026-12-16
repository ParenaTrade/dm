import { processOnce } from "@/lib/payments/events";
import { verifyPaytrCallback } from "@/lib/payments/providers/paytr";
import { handlePaytrNotification } from "@/lib/payments/webhooks";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const OK = () => new Response("OK", { status: 200, headers: { "Content-Type": "text/plain" } });

/**
 * PayTR bildirim URL'si. Cevap düz metin "OK" (PayTR yeniden denemeyi bunun için bırakır).
 * İmza geçersizse işlem yapılmaz. Beklenmeyen sunucu hatasında 500 döner ki PayTR tekrar denesin.
 */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  if (!form) return OK();
  const f = {
    merchant_oid: String(form.get("merchant_oid") ?? ""),
    status: String(form.get("status") ?? ""),
    total_amount: String(form.get("total_amount") ?? ""),
    hash: String(form.get("hash") ?? ""),
  };
  if (!f.merchant_oid || !verifyPaytrCallback(f)) return OK();

  try {
    await processOnce("paytr", `${f.merchant_oid}:${f.status}`, { status: f.status, total: f.total_amount }, () =>
      handlePaytrNotification(f),
    );
    return OK();
  } catch (error) {
    console.error("paytr bildirim hatası:", error);
    return new Response("hata", { status: 500 });
  }
}
