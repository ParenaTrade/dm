import Link from "next/link";
import { getActiveSubscription, getPlan } from "@/lib/account";
import { getCurrentUser } from "@/lib/auth";
import { formatPrice } from "@/lib/format";
import { CopyField } from "@/components/account-actions";

export const dynamic = "force-dynamic";

const FEATURES = [
  { icon: "🎁", title: "Hediye uyarıları", text: "Hediye geldiğinde ekranda görsel ve ses efekti." },
  { icon: "🎙️", title: "Sesli yorum", text: "Yorumlar Türkçe sesli sunucu ile okunur." },
  { icon: "📊", title: "Lider listeleri", text: "Hediye, beğeni ve yorum sıralamalarını göster." },
  { icon: "🎯", title: "Hedef çubukları", text: "Takipçi ve hediye hedeflerini canlı takip et." },
  { icon: "🎬", title: "Racon videoları", text: "Belirli hediye tutarında video tetikle." },
  { icon: "🏺", title: "Hediye kavanozu", text: "Yayın boyunca biriken hediyeleri göster." },
];

export default async function WidgetPage() {
  const user = await getCurrentUser();
  if (!user) return null;
  const [subscription, widgetPlan] = await Promise.all([
    getActiveSubscription(user.id),
    getPlan("maxi-widget"),
  ]);
  const included = subscription?.planSlug === "tam-erisim" || subscription?.planSlug === "widget";
  const widgetUrl = `${process.env.WIDGET_BASE_URL?.replace(/\/+$/, "") ?? "https://oyun.tikmax.tr"}/widget?u=${encodeURIComponent(user.tiktokUsername || user.referralCode.toLowerCase())}`;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Maxi Widget</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-white/45">
          Hediye, takip, beğeni ya da yorum gelince ekranda efekt, resim, video ve ses; sesli yorum ve tuş takımı tek
          yerde. Oyunun içinde ve oyunsuz yayında çalışır.
        </p>
      </div>

      <div className={`card p-5 ${included ? "border-emerald-400/30" : "border-[#ff5a82]/30"}`}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className={`chip ${included ? "!border-emerald-400/30 !bg-emerald-400/10 !text-emerald-300" : "!border-[#ff5a82]/30 !bg-[#ff2d5e]/10 !text-[#ffa9be]"}`}>
              {included ? "Aktif · planına dahil" : "Kilitli"}
            </span>
            <h2 className="mt-2 text-lg font-bold text-white">
              {widgetPlan ? formatPrice(widgetPlan.priceCents, widgetPlan.currency) : "250 ₺"} / 30 gün
            </h2>
            <p className="text-[0.76rem] text-white/40">Tam Erişim abonelerine dahildir.</p>
          </div>
          {included ? (
            <div className="flex flex-wrap gap-2">
              <Link href="/hesap/kurulum" className="btn btn-primary !py-2 !text-xs">Kurulumu aç</Link>
              <Link href="/hesap/oyunlarim" className="btn btn-ghost !py-2 !text-xs">Oyunlarıma dön</Link>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Link href="/odeme?plan=maxi-widget" className="btn btn-primary !py-2 !text-xs">Satın al</Link>
              <Link href="/odeme?plan=tam-erisim" className="btn btn-ghost !py-2 !text-xs">Tam Erişim</Link>
            </div>
          )}
        </div>
        <div className="mt-4">
          <CopyField value={widgetUrl} label="Widget bağlantın" />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {FEATURES.map((feature) => (
          <div key={feature.title} className="card p-4">
            <p className="text-xl">{feature.icon}</p>
            <h3 className="mt-2 text-[0.86rem] font-bold text-white">{feature.title}</h3>
            <p className="mt-1 text-[0.75rem] leading-relaxed text-white/40">{feature.text}</p>
            <span className={`chip mt-3 !text-[0.6rem] ${included ? "!border-emerald-400/25 !text-emerald-300" : ""}`}>
              {included ? "Açık" : "Tam Erişim'de açık"}
            </span>
          </div>
        ))}
      </div>

      <div className="card p-5">
        <h2 className="text-sm font-bold text-white">Widget&apos;ı yayına ekleme</h2>
        <ol className="mt-3 space-y-2.5">
          {[
            "Yukarıdaki widget bağlantısını kopyala.",
            "LIVE Studio, OBS ya da telefon ekran paylaşımında tarayıcı kaynağı olarak ekle.",
            "TikTok kullanıcı adını yayın sırasında bağla; efektler otomatik düşer.",
            "Oyunla birlikte kullanacaksan iki pencereyi alt alta yerleştir.",
          ].map((step, index) => (
            <li key={step} className="flex gap-2.5 text-[0.8rem] leading-relaxed text-white/50">
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white/8 text-[0.62rem] font-bold text-white/70">{index + 1}</span>
              {step}
            </li>
          ))}
        </ol>
        <p className="mt-4 rounded-xl border border-white/8 bg-black/25 px-3 py-2 text-[0.72rem] text-white/35">
          Widget, TikTok yayın kurallarına uygun şekilde çalışır. Şifre veya hesap erişimi istenmez.
        </p>
      </div>
    </div>
  );
}
