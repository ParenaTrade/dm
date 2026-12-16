import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { formatPrice } from "@/lib/format";
import { effectiveStatus, getOrderForUser } from "@/lib/payments/orders";
import { PaytrFrame } from "@/components/checkout/paytr-frame";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kart ile ödeme — TikMax" };

export default async function PaytrPage({ params }: { params: Promise<{ orderNo: string }> }) {
  const { orderNo } = await params;
  const user = await getCurrentUser().catch(() => null);
  if (!user) redirect(`/giris?next=${encodeURIComponent(`/odeme/paytr/${orderNo}`)}`);
  const order = await getOrderForUser(orderNo, user.id);
  if (!order || order.provider !== "paytr") notFound();

  const status = effectiveStatus(order);
  if (status !== "awaiting_payment" || !order.providerRef) redirect(`/odeme/siparis/${order.orderNo}`);

  return (
    <main className="starfield min-h-screen py-10">
      <div className="mx-auto w-full max-w-2xl px-4 sm:px-6">
        <Link href={`/odeme/siparis/${order.orderNo}`} className="text-[0.78rem] text-white/40 hover:text-white">← Siparişe dön</Link>
        <p className="mb-3 mt-3 text-sm text-white/55">
          Sipariş <span className="font-mono text-white/80">{order.orderNo}</span> · {formatPrice(order.amountCents, order.currency)}
        </p>
        <div className="overflow-hidden rounded-2xl bg-white">
          <PaytrFrame token={order.providerRef} />
        </div>
        <p className="mt-3 text-center text-[0.72rem] text-white/35">
          Ödeme sonucu PayTR&apos;den bize iletilir; lisansın otomatik açılır. Sayfayı kapatsan da ödeme tamamlanır.
        </p>
      </div>
    </main>
  );
}
