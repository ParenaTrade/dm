import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, bankAccounts, coupons, cryptoWallets, orders, subscriptions, supportTickets, users } from "@/db/schema";
import { getGames, getSiteStats } from "@/lib/account";
import { getAdminUser, getCurrentUser } from "@/lib/auth";
import { configuredProviders, missingEnv, requestedProviders } from "@/lib/env";
import { formatDate, formatPrice } from "@/lib/format";
import { getSupabaseStatus } from "@/lib/supabase";
import { effectiveStatus } from "@/lib/payments/orders";
import { AdminCoupons, AdminGameManager, AdminOrderActions, AdminPaymentSettings } from "@/components/admin-controls";
import { StatusPill } from "@/components/brand";

export const dynamic = "force-dynamic";
export const metadata = { title: "Yönetim paneli — TikBox" };

const TABS = [
  ["genel", "Genel"],
  ["bekleyen", "Bekleyen ödemeler"],
  ["siparisler", "Siparişler"],
  ["ayarlar", "Banka / Cüzdan"],
  ["kuponlar", "Kuponlar"],
  ["kullanicilar", "Kullanıcılar"],
  ["denetim", "Denetim kayıtları"],
] as const;

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ sekme?: string; q?: string }> }) {
  const { sekme = "genel", q = "" } = await searchParams;
  const admin = await getAdminUser();

  if (!admin) {
    const user = await getCurrentUser().catch(() => null);
    if (!user) redirect("/giris?next=/admin");
    return (
      <main className="starfield flex min-h-[70vh] items-center justify-center px-4">
        <div className="card max-w-md p-7 text-center">
          <p className="text-3xl">🔒</p>
          <h1 className="mt-2 text-lg font-extrabold text-white">Yönetici yetkisi gerekiyor</h1>
          <p className="mt-1 text-sm text-white/50">
            {user.role !== "admin" ? "Bu hesap yönetici değil." : "Yönetici olabilmek için e-postanı doğrulamalısın."}
          </p>
          <Link href="/hesap" className="btn btn-primary mt-4">Hesabıma dön</Link>
        </div>
      </main>
    );
  }

  const tab = TABS.some(([key]) => key === sekme) ? sekme : "genel";

  return (
    <main className="starfield min-h-screen">
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <p className="text-[0.68rem] font-bold uppercase tracking-[0.24em] text-[#ff8aa5]">Yönetim</p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">TikBox kontrol paneli</h1>
            <p className="mt-1 text-sm text-white/45">{admin.email} olarak giriş yapıldı.</p>
          </div>
          <Link href="/" className="btn btn-ghost !py-2 !text-xs">Siteye dön</Link>
        </div>

        <nav className="mt-5 flex flex-wrap gap-2">
          {TABS.map(([key, label]) => (
            <Link
              key={key}
              href={`/admin?sekme=${key}`}
              className={`rounded-full border px-3.5 py-1.5 text-[0.76rem] font-semibold ${tab === key ? "border-[#ff5a82]/60 bg-[#ff2d5e]/15 text-white" : "border-white/10 text-white/50 hover:text-white"}`}
            >
              {label}
            </Link>
          ))}
        </nav>

        <div className="mt-5">
          {tab === "genel" && <GeneralTab />}
          {tab === "bekleyen" && <PendingTab />}
          {tab === "siparisler" && <OrdersTab />}
          {tab === "ayarlar" && <SettingsTab />}
          {tab === "kuponlar" && <CouponsTab />}
          {tab === "kullanicilar" && <UsersTab q={q} />}
          {tab === "denetim" && <AuditTab />}
        </div>
      </div>
    </main>
  );
}

async function GeneralTab() {
  const [games, stats, tickets, recentSubs] = await Promise.all([
    getGames({ includeUnpublished: true }),
    getSiteStats(),
    db.select().from(supportTickets).orderBy(desc(supportTickets.createdAt)).limit(8),
    db
      .select({ id: subscriptions.id, planName: subscriptions.planName, status: subscriptions.status, priceCents: subscriptions.priceCents, currency: subscriptions.currency, endsAt: subscriptions.endsAt, email: users.email })
      .from(subscriptions)
      .innerJoin(users, eq(users.id, subscriptions.userId))
      .orderBy(desc(subscriptions.createdAt))
      .limit(8),
  ]);
  const pending = await db.select({ n: sql<number>`count(*)::int` }).from(orders).where(eq(orders.status, "awaiting_review"));
  const supabase = getSupabaseStatus();
  const requested = requestedProviders();
  const ready = configuredProviders();

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Kullanıcı", value: String(stats.members), hint: "kayıtlı hesap" },
          { label: "Aktif abonelik", value: String(stats.subscriptions), hint: "şu an geçerli" },
          { label: "Bekleyen ödeme", value: String(pending[0]?.n ?? 0), hint: "havale / kripto incelemesi" },
          { label: "Yayında oyun", value: String(games.filter((g) => g.isPublished).length), hint: `${games.length} toplam` },
        ].map((card) => (
          <div key={card.label} className="card p-4">
            <p className="text-[0.62rem] font-bold uppercase tracking-[0.16em] text-white/35">{card.label}</p>
            <p className="mt-1.5 text-xl font-extrabold text-white">{card.value}</p>
            <p className="text-[0.66rem] text-white/30">{card.hint}</p>
          </div>
        ))}
      </div>

      <div className="mt-5">
        <AdminGameManager
          initialGames={games.map((g) => ({ id: g.id, title: g.title, slug: g.slug, category: g.category, isFree: g.isFree, isPublished: g.isPublished, featured: g.featured }))}
        />
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        <div className="card overflow-hidden">
          <div className="border-b border-white/8 px-4 py-3"><h2 className="text-sm font-bold text-white">Son abonelikler</h2></div>
          {recentSubs.length === 0 ? (
            <p className="px-4 py-5 text-center text-[0.78rem] text-white/35">Kayıt yok.</p>
          ) : (
            <div className="divide-y divide-white/5">
              {recentSubs.map((sub) => (
                <div key={sub.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[0.76rem]">
                  <span className="min-w-0 flex-1 truncate text-white/70">{sub.email}</span>
                  <span className="text-white/40">{sub.planName}</span>
                  <StatusPill status={sub.status} />
                  <span className="text-white/55">{sub.priceCents === 0 ? "ücretsiz" : formatPrice(sub.priceCents, sub.currency)}</span>
                  <span className="text-[0.65rem] text-white/25">{formatDate(sub.endsAt)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="card overflow-hidden">
          <div className="border-b border-white/8 px-4 py-3"><h2 className="text-sm font-bold text-white">Destek talepleri</h2></div>
          {tickets.length === 0 ? (
            <p className="px-4 py-5 text-center text-[0.78rem] text-white/35">Henüz talep yok.</p>
          ) : (
            <div className="max-h-[280px] divide-y divide-white/5 overflow-y-auto">
              {tickets.map((t) => (
                <div key={t.id} className="px-4 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[0.78rem] font-semibold text-white/80">{t.name} · {t.topic}</p>
                    <StatusPill status={t.status} />
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[0.72rem] text-white/40">{t.message}</p>
                  <p className="mt-1 text-[0.64rem] text-white/25">{t.email} · {formatDate(t.createdAt)}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card mt-5 p-4">
        <h2 className="text-sm font-bold text-white">Altyapı durumu</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "PostgreSQL / Drizzle", value: "bağlı" },
            { label: "Supabase Realtime", value: supabase.realtimeReady ? "hazır" : "beklemede" },
            { label: "Service role (dekont)", value: supabase.serviceKey ? "tanımlı" : "tanımsız" },
            { label: "E-posta", value: process.env.RESEND_API_KEY || process.env.SMTP_HOST ? "tanımlı" : "tanımsız" },
          ].map((row) => (
            <div key={row.label} className="rounded-xl border border-white/8 bg-black/20 px-3 py-2">
              <p className="text-[0.62rem] uppercase tracking-[0.12em] text-white/30">{row.label}</p>
              <p className={`mt-0.5 text-[0.8rem] font-semibold ${row.value === "tanımsız" || row.value === "beklemede" ? "text-amber-300" : "text-emerald-300"}`}>{row.value}</p>
            </div>
          ))}
        </div>
        <h3 className="mt-4 text-[0.7rem] font-bold uppercase tracking-[0.16em] text-white/35">Ödeme yöntemleri</h3>
        <div className="mt-2 flex flex-wrap gap-2 text-[0.74rem]">
          {(["paytr", "stripe", "bank", "crypto"] as const).map((id) => {
            const on = ready.includes(id);
            const asked = requested.includes(id);
            const missing = missingEnv(id);
            return (
              <span key={id} className={`rounded-full border px-3 py-1 ${on ? "border-emerald-400/40 text-emerald-300" : "border-white/10 text-white/40"}`}>
                {id} · {on ? "açık" : asked ? `eksik: ${missing.join(", ")}` : "kapalı"}
              </span>
            );
          })}
        </div>
      </div>
    </>
  );
}

async function PendingTab() {
  const rows = await db
    .select({ order: orders, email: users.email, name: users.name })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.userId))
    .where(eq(orders.status, "awaiting_review"))
    .orderBy(desc(orders.updatedAt));
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-extrabold text-white">Bekleyen ödemeler ({rows.length})</h2>
      {rows.length === 0 && <p className="card p-6 text-center text-[0.82rem] text-white/40">İncelenecek ödeme yok.</p>}
      {rows.map(({ order, email, name }) => {
        const notice = (order.notice ?? {}) as Record<string, unknown>;
        return (
          <div key={order.id} className="card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[0.8rem]">
              <span className="font-mono font-bold text-white">{order.orderNo}</span>
              <span className="text-white/55">{order.provider === "bank" ? "Havale/EFT" : order.provider === "crypto" ? "Kripto" : order.provider}</span>
              <span className="font-bold text-white">{formatPrice(order.amountCents, order.currency)}</span>
              {order.flag && <span className="rounded-full border border-amber-400/40 px-2 py-0.5 text-[0.65rem] text-amber-300">{order.flag}</span>}
            </div>
            <p className="mt-1 text-[0.74rem] text-white/45">{name} · {email} · plan: {order.planSlug}</p>
            <div className="mt-2 grid gap-1 text-[0.74rem] text-white/55 sm:grid-cols-2">
              {notice.senderName ? <p>Gönderen: <b className="text-white/80">{String(notice.senderName)}</b></p> : null}
              {notice.amount !== undefined ? <p>Bildirilen tutar: <b className="text-white/80">{String(notice.amount)}</b></p> : null}
              {notice.paidAt ? <p>Tarih: <b className="text-white/80">{String(notice.paidAt)}</b></p> : null}
              {order.txid ? <p className="break-all sm:col-span-2">TXID: <code className="text-white/80">{order.txid}</code> {notice.network ? `(${String(notice.network)})` : ""}</p> : null}
            </div>
            <AdminOrderActions orderId={order.id} expectedCents={order.amountCents} hasReceipt={Boolean(notice.receiptPath)} />
          </div>
        );
      })}
    </div>
  );
}

async function OrdersTab() {
  const rows = await db
    .select({ order: orders, email: users.email })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.userId))
    .orderBy(desc(orders.createdAt))
    .limit(100);
  return (
    <div className="card overflow-hidden">
      <div className="border-b border-white/8 px-4 py-3 text-sm font-bold text-white">Son siparişler</div>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-center text-[0.78rem] text-white/35">Sipariş yok.</p>
      ) : (
        <div className="divide-y divide-white/5">
          {rows.map(({ order, email }) => (
            <div key={order.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[0.75rem]">
              <span className="font-mono text-white/70">{order.orderNo}</span>
              <span className="min-w-0 flex-1 truncate text-white/45">{email}</span>
              <span className="text-white/40">{order.planSlug}</span>
              <span className="text-white/40">{order.provider}</span>
              <StatusPill status={effectiveStatus(order)} />
              <span className="font-semibold text-white/80">{formatPrice(order.amountCents, order.currency)}</span>
              <span className="text-[0.65rem] text-white/25">{formatDate(order.createdAt)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

async function SettingsTab() {
  const [banks, wallets] = await Promise.all([
    db.select().from(bankAccounts).orderBy(bankAccounts.createdAt),
    db.select().from(cryptoWallets).orderBy(cryptoWallets.createdAt),
  ]);
  return <AdminPaymentSettings banks={banks} wallets={wallets} />;
}

async function CouponsTab() {
  const rows = await db.select().from(coupons).orderBy(coupons.code);
  return <AdminCoupons coupons={rows.map((c) => ({ code: c.code, percentOff: c.percentOff, active: c.active, redeemedCount: c.redeemedCount, maxRedemptions: c.maxRedemptions, expiresAt: c.expiresAt?.toISOString() ?? null, perUserLimit: c.perUserLimit }))} />;
}

async function UsersTab({ q }: { q: string }) {
  const term = q.trim();
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role, verified: users.emailVerifiedAt, createdAt: users.createdAt })
    .from(users)
    .where(term ? or(ilike(users.email, `%${term}%`), ilike(users.name, `%${term}%`)) : undefined)
    .orderBy(desc(users.createdAt))
    .limit(50);
  return (
    <div className="card overflow-hidden">
      <form className="flex gap-2 border-b border-white/8 p-3" action="/admin">
        <input type="hidden" name="sekme" value="kullanicilar" />
        <input name="q" defaultValue={term} placeholder="E-posta veya ad ara…" className="input" />
        <button className="btn btn-primary shrink-0">Ara</button>
      </form>
      <div className="divide-y divide-white/5">
        {rows.map((u) => (
          <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[0.75rem]">
            <span className="min-w-0 flex-1 truncate text-white/75">{u.name} · {u.email}</span>
            <span className={u.verified ? "text-emerald-300" : "text-amber-300"}>{u.verified ? "doğrulanmış" : "doğrulanmamış"}</span>
            <span className="text-white/40">{u.role}</span>
            <span className="text-[0.65rem] text-white/25">{formatDate(u.createdAt)}</span>
          </div>
        ))}
        {rows.length === 0 && <p className="px-4 py-6 text-center text-[0.78rem] text-white/35">Kullanıcı bulunamadı.</p>}
      </div>
    </div>
  );
}

async function AuditTab() {
  const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(100);
  return (
    <div className="card overflow-hidden">
      <div className="border-b border-white/8 px-4 py-3 text-sm font-bold text-white">Denetim kayıtları</div>
      <div className="max-h-[560px] divide-y divide-white/5 overflow-y-auto">
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-[0.72rem]">
            <span className="font-mono text-white/70">{r.action}</span>
            <span className="text-white/40">{r.entity} {r.entityId ? `· ${r.entityId.slice(0, 8)}` : ""}</span>
            <span className="text-white/30">{r.ip ?? "-"}</span>
            <span className="text-[0.65rem] text-white/25">{formatDate(r.createdAt)}</span>
          </div>
        ))}
        {rows.length === 0 && <p className="px-4 py-6 text-center text-[0.78rem] text-white/35">Kayıt yok.</p>}
      </div>
    </div>
  );
}
