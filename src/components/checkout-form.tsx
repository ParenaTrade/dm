"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatPrice } from "@/lib/format";

type Method = { provider: string; label: string; currency: string; amountCents: number };
type GameOption = { id: string; title: string };

type Applied = { code: string; percentOff: number; discountCents: number; amountCents: number };

export function CheckoutForm({
  plan,
  methods,
  games,
  initialGameId,
  verified,
}: {
  plan: { slug: string; name: string; interval: string; durationDays: number; kind: string };
  methods: Method[];
  games: GameOption[];
  initialGameId?: string;
  verified: boolean;
}) {
  const router = useRouter();
  const [provider, setProvider] = useState(methods[0]?.provider ?? "");
  const [gameId, setGameId] = useState(initialGameId ?? games[0]?.id ?? "");
  const [couponInput, setCouponInput] = useState("");
  const [applied, setApplied] = useState<Applied | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const method = methods.find((m) => m.provider === provider);
  const needsGame = plan.kind === "single";

  // Gösterilen tutar yalnızca önizlemedir; asıl tutar sunucuda yeniden hesaplanır.
  const subtotal = method?.amountCents ?? 0;
  const discount = applied ? Math.min(subtotal, Math.round((subtotal * applied.percentOff) / 100)) : 0;
  const total = Math.max(0, subtotal - discount);

  async function applyCoupon(nextProvider = provider) {
    const code = couponInput.trim();
    if (!code) return;
    setError(null);
    const res = await fetch("/api/coupons/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planSlug: plan.slug, code, provider: nextProvider }),
    });
    const data = (await res.json()) as Applied & { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      setApplied(null);
      setError(data.error ?? "Kupon uygulanamadı");
      return;
    }
    setApplied(data);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!method) return setError("Bir ödeme yöntemi seç.");
    setLoading(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planSlug: plan.slug,
          provider,
          gameId: needsGame ? gameId : undefined,
          couponCode: applied?.code ?? undefined,
          accepted,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; next?: { kind: string; url: string } };
      if (!res.ok || !data.ok || !data.next) {
        setError(data.error ?? "Sipariş oluşturulamadı");
        setLoading(false);
        return;
      }
      if (data.next.kind === "redirect") window.location.href = data.next.url; // Stripe / harici ödeme sayfası
      else router.push(data.next.url);
    } catch {
      setError("Bağlantı hatası, tekrar dene.");
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="card p-6 sm:p-7">
      <div className="flex items-start justify-between gap-4 border-b border-white/8 pb-4">
        <div>
          <p className="text-[0.68rem] font-bold uppercase tracking-[0.2em] text-[#ff8aa5]">1 · Seçilen plan</p>
          <h2 className="mt-1 text-xl font-extrabold text-white">{plan.name}</h2>
          <p className="text-[0.78rem] text-white/45">
            {plan.durationDays} gün erişim · {plan.interval === "once" ? "tek ödeme" : "her dönem ödenir, süre üst üste eklenir"}
          </p>
        </div>
        {method && <p className="shrink-0 text-right text-xl font-extrabold text-white">{formatPrice(subtotal, method.currency)}</p>}
      </div>

      {!verified && (
        <p className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3.5 py-2.5 text-[0.8rem] text-amber-100">
          Ödeme yapmak için önce e-postanı doğrulaman gerekiyor. Hesabım sayfasındaki uyarıdan doğrulama e-postasını tekrar
          isteyebilirsin.
        </p>
      )}

      {needsGame && (
        <div className="mt-4">
          <label className="label" htmlFor="co-game">Hangi oyun için?</label>
          <select id="co-game" className="input" value={gameId} onChange={(e) => setGameId(e.target.value)} required>
            {games.map((g) => (
              <option key={g.id} value={g.id}>{g.title}</option>
            ))}
          </select>
        </div>
      )}

      <div className="mt-5">
        <p className="text-[0.7rem] font-bold uppercase tracking-[0.18em] text-white/35">2 · Ödeme yöntemi</p>
        {methods.length === 0 ? (
          <p className="mt-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3 text-[0.8rem] text-white/55">
            Bu plan için şu an kullanılabilir bir ödeme yöntemi yok. Lütfen destekle iletişime geç.
          </p>
        ) : (
          <div className="mt-2 grid gap-2">
            {methods.map((m) => (
              <label
                key={m.provider}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-[0.82rem] ${
                  provider === m.provider ? "border-[#ff5a82]/60 bg-[#ff2d5e]/10" : "border-white/10 bg-white/[0.02]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <input
                    type="radio"
                    name="provider"
                    value={m.provider}
                    checked={provider === m.provider}
                    onChange={() => {
                      setProvider(m.provider);
                      if (applied) void applyCoupon(m.provider);
                    }}
                    className="accent-[#ff2d5e]"
                  />
                  <span className="font-semibold text-white/90">{m.label}</span>
                </span>
                <span className="text-white/60">{formatPrice(m.amountCents, m.currency)}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4">
        <label className="label" htmlFor="co-coupon">Kupon kodu</label>
        <div className="flex gap-2">
          <input id="co-coupon" className="input uppercase" value={couponInput} onChange={(e) => setCouponInput(e.target.value)} placeholder="Varsa kupon kodun" />
          <button type="button" onClick={() => void applyCoupon()} className="btn btn-ghost shrink-0">Uygula</button>
        </div>
        {applied && <p className="mt-1.5 text-[0.72rem] text-emerald-300">{applied.code} uygulandı · %{applied.percentOff} indirim</p>}
      </div>

      {method && (
        <div className="mt-5 space-y-1.5 border-t border-white/8 pt-4 text-[0.82rem]">
          <div className="flex justify-between text-white/50"><span>Ara toplam</span><span>{formatPrice(subtotal, method.currency)}</span></div>
          {discount > 0 && <div className="flex justify-between text-emerald-300"><span>İndirim</span><span>-{formatPrice(discount, method.currency)}</span></div>}
          <div className="flex justify-between pt-1 text-base font-bold text-white"><span>Toplam</span><span>{formatPrice(total, method.currency)}</span></div>
        </div>
      )}

      <label className="mt-4 flex cursor-pointer items-start gap-2 text-[0.74rem] leading-relaxed text-white/50">
        <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-0.5 h-3.5 w-3.5 accent-[#ff2d5e]" required />
        <span>
          <Link href="/mesafeli-satis" target="_blank" className="text-white/75 underline">Mesafeli Satış Sözleşmesi</Link>,{" "}
          <Link href="/iade-kosullari" target="_blank" className="text-white/75 underline">İade ve İptal Koşulları</Link> ve{" "}
          <Link href="/gizlilik" target="_blank" className="text-white/75 underline">Gizlilik</Link> /{" "}
          <Link href="/kvkk" target="_blank" className="text-white/75 underline">KVKK Aydınlatma Metni</Link>&apos;ni okudum, kabul ediyorum.
        </span>
      </label>

      {error && <p className="mt-3 rounded-xl border border-rose-400/30 bg-rose-400/10 px-3 py-2 text-[0.78rem] text-rose-200">{error}</p>}

      <button type="submit" disabled={loading || !verified || !method || !accepted} className="btn btn-primary mt-4 w-full !py-3.5 disabled:opacity-50">
        {loading ? "Sipariş oluşturuluyor…" : method ? `3 · Ödemeye geç · ${formatPrice(total, method.currency)}` : "Ödemeye geç"}
      </button>
      <p className="mt-2 text-center text-[0.65rem] leading-relaxed text-white/30">
        Kart bilgisi bu sitede girilmez ve sunucumuza uğramaz; ödeme sağlayıcının güvenli sayfasında yapılır.
      </p>
    </form>
  );
}
