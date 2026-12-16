import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { getAdminUser } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { signedReceiptUrl } from "@/lib/receipts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Dekont: özel kovadan 60 sn geçerli imzalı adrese yönlendirir (yalnızca yönetici). */
export async function GET(request: Request) {
  const admin = await getAdminUser();
  if (!admin) return jsonError("Yetkisiz", 403);
  const id = new URL(request.url).searchParams.get("orderId") ?? "";
  const rows = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  const path = (rows[0]?.notice as { receiptPath?: string } | null)?.receiptPath;
  if (!path) return jsonError("Dekont yok", 404);
  const url = await signedReceiptUrl(path);
  if (!url) return jsonError("Dekont adresi alınamadı (Supabase Storage yapılandırması?)", 503);
  return Response.redirect(url, 302);
}
