import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { referralRewards, users } from "@/db/schema";
import { getActiveSubscription } from "@/lib/account";
import { getCurrentUser } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { CopyField } from "@/components/account-actions";

export const dynamic = "force-dynamic";

export default async function InvitePage() {
  const user = await getCurrentUser();
  if (!user) return null;
  const [invitees, subscription, rewards] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, email: users.email, createdAt: users.createdAt })
      .from(users)
      .where(eq(users.referredBy, user.referralCode))
      .limit(20),
    getActiveSubscription(user.id),
    db.select({ inviteeId: referralRewards.inviteeId, days: referralRewards.days }).from(referralRewards).where(eq(referralRewards.inviterId, user.id)),
  ]);
  const rewardedDays = rewards.reduce((total, row) => total + row.days, 0);

  const inviteLink = `${process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ?? ""}/giris?ref=${user.referralCode}`;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(
    `TikTok yayınını oyuna çevir! TikBox'ta ${user.name} davetiyesiyle gel, ikimize de +7 gün: ${inviteLink}`,
  )}`;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Davet et, +7 gün kazan</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-white/45">
          Davet bağlantını yayıncı arkadaşlarına gönder. Arkadaşının ilk ücretli ödemesi onaylanınca senin ve
          arkadaşının aktif aboneliğine 7 gün eklenir (tek sefer).
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: "Davetinle gelen", value: String(invitees.length), hint: "kayıtlı yayıncı" },
          { label: "Kazanılan gün", value: String(rewardedDays), hint: "gerçekten eklenen gün" },
          { label: "Mevcut plan", value: subscription?.planName ?? "Ücretsiz", hint: subscription ? formatDate(subscription.endsAt) : "—" },
        ].map((stat) => (
          <div key={stat.label} className="card p-4">
            <p className="text-[0.65rem] font-bold uppercase tracking-[0.16em] text-white/35">{stat.label}</p>
            <p className="mt-1.5 text-xl font-extrabold text-white">{stat.value}</p>
            <p className="text-[0.68rem] text-white/35">{stat.hint}</p>
          </div>
        ))}
      </div>

      <div className="card border-[#ff5a82]/30 p-5">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <CopyField value={inviteLink} label="Davet bağlantın" />
            <div className="mt-3">
              <CopyField value={user.referralCode} label="Davet kodun" />
            </div>
          </div>
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-white/8 bg-black/25 p-4">
            <div>
              <p className="text-[0.82rem] font-bold text-white">Nasıl çalışır?</p>
              <ol className="mt-2 space-y-1.5 text-[0.76rem] text-white/45">
                <li>1. Bağlantını arkadaşına gönder.</li>
                <li>2. Arkadaşın kayıt olurken davet kodun otomatik eklenir.</li>
                <li>3. İlk ücretli ödeme onaylanınca ikinize de 7 gün eklenir.</li>
              </ol>
            </div>
            <div className="flex flex-wrap gap-2">
              <a href={whatsapp} target="_blank" rel="noreferrer" className="btn btn-primary !py-2 !text-xs">
                WhatsApp ile paylaş
              </a>
              <Link href="/fiyatlar" className="btn btn-ghost !py-2 !text-xs">Planları gör</Link>
            </div>
          </div>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/8 px-4 py-3">
          <h2 className="text-sm font-bold text-white">Davet ettiğin yayıncılar</h2>
          <span className="text-[0.68rem] text-white/35">{invitees.length} kişi</span>
        </div>
        {invitees.length === 0 ? (
          <p className="px-4 py-6 text-center text-[0.8rem] text-white/35">
            Henüz davet kullanılmadı. İlk davetini bugün gönder.
          </p>
        ) : (
          <div className="divide-y divide-white/5">
            {invitees.map((invitee) => (
              <div key={invitee.email} className="flex items-center justify-between gap-2 px-4 py-2.5 text-[0.8rem]">
                <span className="font-semibold text-white/80">{invitee.name}</span>
                <span className="text-white/35">{invitee.email}</span>
                <span className="text-white/30">{formatDate(invitee.createdAt)}</span>
                {rewards.some((r) => r.inviteeId === invitee.id) ? (
                  <span className="chip !border-emerald-400/25 !text-[0.6rem] !text-emerald-300">+7 gün eklendi</span>
                ) : (
                  <span className="chip !text-[0.6rem] !text-white/40">ilk ödemeyi bekliyor</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
