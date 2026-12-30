/**
 * FAZ 12A/12B/12C + FAZ 13 — Sesli Asistan sipariş aktarımı (POST).
 *
 * Sipariş yalnızca İŞLETMEYE iletilir; DampingVar ödeme almaz ve tahsil etmez.
 * Kurallar WEB siparişiyle birebir aynıdır: oturum zorunlu, mod/saat/bölge kontrolü,
 * fiyatın sunucuda çözülmesi, kampanya + KDV dökümü (karma oran, KDV dahil/hariç),
 * atomik sipariş + order_details kaydı. Ortak çekirdek: lib/order-submit.ts#placeOrder.
 */
import { placeOrder } from "@/lib/order-submit";

type Row = Record<string, unknown>;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Row;
  return placeOrder(body, "VOICE");
}
