import Link from "next/link";
import { getActiveSubscription } from "@/lib/account";
import { getCurrentUser } from "@/lib/auth";
import { getSupabaseStatus } from "@/lib/supabase";
import { ProfileForm } from "@/components/account-actions";
import { StatusPill } from "@/components/brand";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) return null;
  const subscription = await getActiveSubscription(user.id);
  const supabase = getSupabaseStatus();
  const rows = [
    { label: "Supabase URL", value: supabase.url },
    { label: "Supabase anon key", value: supabase.anonKey },
    { label: "Supabase service key", value: supabase.serviceKey },
    { label: "Realtime hazır", value: supabase.realtimeReady },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Hesap ayarları</h1>
        <p className="mt-1 text-sm text-white/45">Profilini ve giriş bilgilerini buradan yönetebilirsin.</p>
      </div>

      <ProfileForm
        name={user.name}
        email={user.email}
        tiktokUsername={user.tiktokUsername ?? ""}
        referralCodeValue={user.referralCode}
      />

      <div className="grid gap-3 md:grid-cols-2">
        <div className="card p-5">
          <h2 className="text-sm font-bold text-white">Abonelik durumu</h2>
          <div className="mt-3 flex items-center gap-2">
            <span className="text-lg font-extrabold text-white">{subscription?.planName ?? "Ücretsiz hesap"}</span>
            {subscription && <StatusPill status={subscription.status} />}
          </div>
          <p className="mt-1 text-[0.76rem] text-white/40">
            {subscription ? "Planını abonelikler sayfasından yönetebilirsin." : "Tüm oyunlar için Tam Erişim'e geçebilirsin."}
          </p>
          <Link href="/hesap/abonelik" className="btn btn-ghost mt-3 !py-2 !text-xs">Aboneliği yönet</Link>
        </div>

        <div className="card p-5">
          <h2 className="text-sm font-bold text-white">Teknik durum</h2>
          <p className="mt-1 text-[0.72rem] text-white/40">
            Supabase Realtime + PostgreSQL altyapısı. Anahtar tanımlıysa canlı etkinlikler broadcast edilir.
          </p>
          <div className="mt-3 space-y-1.5">
            {rows.map((row) => (
              <div key={row.label} className="flex items-center justify-between rounded-lg border border-white/8 bg-black/20 px-2.5 py-1.5 text-[0.72rem]">
                <span className="text-white/45">{row.label}</span>
                <span className={row.value ? "text-emerald-300" : "text-white/25"}>{row.value ? "bağlı" : "tanımsız"}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card border-rose-400/20 p-5">
        <h2 className="text-sm font-bold text-white">Hesabı kapatma</h2>
        <p className="mt-1 text-[0.78rem] leading-relaxed text-white/40">
          Hesabını kapatmak istersen destek ekibine WhatsApp üzerinden yaz. Aktif abonelik varsa önce iptal edilmesi
          gerekir; kalan dönem iadesi politika kapsamında değerlendirilir.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/hesap/abonelik" className="btn btn-ghost !py-2 !text-xs">Aboneliği iptal et</Link>
          <Link href="/destek" className="btn btn-outline-brand !py-2 !text-xs">Destek ile görüş</Link>
        </div>
      </div>
    </div>
  );
}
