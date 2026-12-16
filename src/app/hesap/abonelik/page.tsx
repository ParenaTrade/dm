import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { getActiveSubscription, getPayments, getPlans, getSubscriptions } from "@/lib/account";
import { effectiveStatus } from "@/lib/payments/orders";
import { getCurrentUser } from "@/lib/auth";
import { daysBetween, formatDate, formatPrice } from "@/lib/format";
import { CancelSubscriptionButton } from "@/components/account-actions";
import { StatusPill } from "@/components/brand";

export const dynamic = "force-dynamic";

export default async function SubscriptionPage() {
  const user = await getCurrentUser();
  if (!user) return null;
  const [subscription, history, payments, plans, myOrders] = await Promise.all([
    getActiveSubscription(user.id),
    getSubscriptions(user.id),
    getPayments(user.id),
    getPlans(),
    db.select().from(orders).where(eq(orders.userId, user.id)).orderBy(desc(orders.createdAt)).limit(20),
  ]);
  const pendingOrders = myOrders.filter((order) => ["pending", "awaiting_payment", "awaiting_review"].includes(effectiveStatus(order)));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Aboneliklerim</h1>
        <p className="mt-1 text-sm text-white/45">Planını yönet, ödeme geçmişini gör, tek tıkla iptal et.</p>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="card p-4 md:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[0.65rem] font-bold uppercase tracking-[0.16em] text-white/35">Aktif plan</p>
              <div className="mt-1 flex items-center gap-2">
                <h2 className="text-xl font-extrabold text-white">{subscription?.planName ?? "Ücretsiz hesap"}</h2>
                {subscription && <StatusPill status={subscription.status} />}
              </div>
            </div>
            {subscription && (
              <p className="text-right">
                <span className="block text-lg font-extrabold text-white">
                  {subscription.priceCents === 0 ? "Ücretsiz" : formatPrice(subscription.priceCents, subscription.currency)}
                </span>
                <span className="text-[0.68rem] text-white/35">
                  {subscription.cancelAtPeriodEnd ? "dönem sonunda sona erecek" : "süre dolmadan uzatabilirsin"}
                </span>
              </p>
            )}
          </div>
          {subscription ? (
            <>
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: "Başlangıç", value: formatDate(subscription.startsAt) },
                  { label: "Bitiş", value: formatDate(subscription.endsAt) },
                  { label: "Kalan gün", value: `${daysBetween(subscription.endsAt)} gün` },
                  { label: "Plan türü", value: subscription.planSlug },
                ].map((item) => (
                  <div key={item.label} className="rounded-xl border border-white/8 bg-black/25 px-3 py-2">
                    <p className="text-[0.6rem] uppercase tracking-[0.12em] text-white/30">{item.label}</p>
                    <p className="mt-0.5 text-[0.8rem] font-semibold text-white/80">{item.value}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Link href="/fiyatlar" className="btn btn-primary !py-2 !text-xs">Planı yükselt</Link>
                {subscription.cancelAtPeriodEnd ? (
                  <span className="text-[0.72rem] text-amber-300">Bu abonelik dönem sonunda yenilenmeyecek.</span>
                ) : subscription.planSlug === "deneme" ? null : (
                  <>
                    <CancelSubscriptionButton subscriptionId={subscription.id} />
                    <span className="text-[0.68rem] text-white/30">İptal = yenilememe. Bitiş tarihine kadar erişim açık kalır.</span>
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="mt-4">
              <p className="text-[0.82rem] text-white/45">Aktif aboneliğin yok. Tam Erişim ile yayındaki tüm oyunları tek üyelikte aç.</p>
              <Link href="/fiyatlar" className="btn btn-primary mt-3 !py-2 !text-xs">Planları gör</Link>
            </div>
          )}
        </div>

        <div className="card p-4">
          <p className="text-[0.65rem] font-bold uppercase tracking-[0.16em] text-white/35">Ödeme yöntemleri</p>
          <p className="mt-2 text-[0.8rem] leading-relaxed text-white/55">
            Kart (PayTR / Stripe), havale/EFT ve kripto ile ödeme yapabilirsin. Kart bilgisi sitemizde hiç saklanmaz ve
            sunucumuza uğramaz.
          </p>
          <Link href="/fiyatlar" className="btn btn-ghost mt-3 w-full !py-2 !text-xs">Planı uzat / yükselt</Link>
        </div>
      </div>

      {pendingOrders.length > 0 && (
        <section className="card overflow-hidden border-amber-400/30">
          <div className="border-b border-white/8 px-4 py-3 text-sm font-bold text-amber-200">Bekleyen siparişler</div>
          <div className="divide-y divide-white/5">
            {pendingOrders.map((order) => (
              <div key={order.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[0.78rem]">
                <span className="font-mono text-white/60">{order.orderNo}</span>
                <span className="text-white/45">{order.provider === "bank" ? "Havale/EFT" : order.provider === "crypto" ? "Kripto" : "Kart"}</span>
                <StatusPill status={effectiveStatus(order)} />
                <span className="font-semibold text-white">{formatPrice(order.amountCents, order.currency)}</span>
                <Link href={`/odeme/siparis/${order.orderNo}`} className="btn btn-ghost !py-1 !text-[0.7rem]">Siparişe git</Link>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/8 px-4 py-3">
          <h2 className="text-sm font-bold text-white">Ödeme geçmişi</h2>
          <span className="text-[0.68rem] text-white/35">{payments.length} kayıt</span>
        </div>
        {payments.length === 0 ? (
          <p className="px-4 py-6 text-center text-[0.8rem] text-white/35">Henüz ödeme kaydı yok.</p>
        ) : (
          <div className="divide-y divide-white/5">
            {payments.map((payment) => (
              <div key={payment.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[0.78rem]">
                <span className="text-white/45">{formatDate(payment.createdAt)}</span>
                <span className="font-mono text-[0.7rem] text-white/35">{payment.reference}</span>
                <span className="text-white/60">{payment.couponCode ? `kupon: ${payment.couponCode}` : "—"}</span>
                <StatusPill status={payment.status} />
                <span className="font-semibold text-white">{formatPrice(payment.amountCents, payment.currency)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.14em] text-white/40">Abonelik geçmişi</h2>
        {history.length === 0 ? (
          <div className="card p-5 text-center text-[0.8rem] text-white/35">Kayıt yok.</div>
        ) : (
          <div className="space-y-2">
            {history.map((item) => (
              <div key={item.id} className="card flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[0.78rem]">
                <span className="font-semibold text-white/85">{item.planName}</span>
                <span className="text-white/40">{formatDate(item.startsAt)} → {formatDate(item.endsAt)}</span>
                <StatusPill status={item.status} />
                <span className="text-white/60">{item.priceCents === 0 ? "Ücretsiz" : formatPrice(item.priceCents, item.currency)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.14em] text-white/40">Diğer planlar</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {plans.map((plan) => (
            <div key={plan.id} className={`card p-4 ${plan.slug === subscription?.planSlug ? "border-[#ff5a82]/40" : ""}`}>
              <div className="flex items-center justify-between">
                <h3 className="text-[0.82rem] font-bold text-white">{plan.name}</h3>
                {plan.highlighted && <span className="chip !border-[#ff5a82]/30 !text-[0.55rem] !text-[#ffa9be]">Popüler</span>}
              </div>
              <p className="mt-1 text-lg font-extrabold text-white">
                {plan.priceCents === 0 ? "Ücretsiz" : formatPrice(plan.priceCents, plan.currency)}
              </p>
              <p className="mt-0.5 text-[0.68rem] text-white/35">{plan.tagline}</p>
              <Link href={`/odeme?plan=${plan.slug}`} className="btn btn-ghost mt-3 w-full !py-1.5 !text-[0.7rem]">
                {plan.priceCents === 0 ? "Ücretsiz başla" : "Bu planı al"}
              </Link>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
