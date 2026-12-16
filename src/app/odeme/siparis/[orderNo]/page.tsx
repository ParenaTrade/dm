import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { db } from "@/db";
import { bankAccounts, cryptoWallets, plans } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { cryptoMode } from "@/lib/env";
import { effectiveStatus, getOrderForUser } from "@/lib/payments/orders";
import { receiptsConfigured } from "@/lib/receipts";
import { OrderView } from "@/components/checkout/order-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sipariş — TikBox" };

export default async function OrderPage({ params }: { params: Promise<{ orderNo: string }> }) {
  const { orderNo } = await params;
  const user = await getCurrentUser().catch(() => null);
  if (!user) redirect(`/giris?next=${encodeURIComponent(`/odeme/siparis/${orderNo}`)}`);

  const order = await getOrderForUser(orderNo, user.id); // başkasının siparişi → 404
  if (!order) notFound();

  const [planRow] = await db.select({ name: plans.name }).from(plans).where(eq(plans.slug, order.planSlug)).limit(1);
  const banks = order.provider === "bank"
    ? await db.select().from(bankAccounts).where(and(eq(bankAccounts.active, true), eq(bankAccounts.currency, order.currency)))
    : [];
  const walletRows = order.provider === "crypto" && cryptoMode() === "manual"
    ? await db.select().from(cryptoWallets).where(eq(cryptoWallets.active, true))
    : [];
  const wallets = await Promise.all(
    walletRows.map(async (w) => ({ id: w.id, network: w.network, asset: w.asset, address: w.address, qr: await QRCode.toDataURL(w.address, { margin: 1, width: 220 }) })),
  );

  return (
    <main className="starfield min-h-screen py-10 sm:py-14">
      <div className="mx-auto w-full max-w-xl px-4 sm:px-6">
        <Link href="/hesap/abonelik" className="text-[0.78rem] text-white/40 hover:text-white">← Aboneliklerim</Link>
        <h1 className="mb-4 mt-3 text-2xl font-extrabold text-white">Siparişin</h1>
        <OrderView
          order={{
            orderNo: order.orderNo,
            status: effectiveStatus(order),
            provider: order.provider,
            amountCents: order.amountCents,
            currency: order.currency,
            expiresAt: order.expiresAt.toISOString(),
            planName: planRow?.name ?? order.planSlug,
            noticeSubmitted: order.status === "awaiting_review",
          }}
          banks={banks.map((b) => ({ id: b.id, bankName: b.bankName, accountHolder: b.accountHolder, iban: b.iban }))}
          wallets={wallets}
          receiptsEnabled={receiptsConfigured()}
        />
      </div>
    </main>
  );
}
