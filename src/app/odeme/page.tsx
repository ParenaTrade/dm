import Link from "next/link";
import { redirect } from "next/navigation";
import { getGames, getPlan } from "@/lib/account";
import { getCurrentUser } from "@/lib/auth";
import { listAvailableMethods } from "@/lib/payments";
import { CheckoutForm } from "@/components/checkout-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ödeme — TikBox" };

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ plan?: string; game?: string }> }) {
  const { plan: planSlug, game: gameSlug } = await searchParams;
  const slug = planSlug ?? "tam-erisim";

  const user = await getCurrentUser().catch(() => null);
  if (!user) {
    const back = `/odeme?plan=${encodeURIComponent(slug)}${gameSlug ? `&game=${encodeURIComponent(gameSlug)}` : ""}`;
    redirect(`/giris?next=${encodeURIComponent(back)}`);
  }
  if (slug === "deneme") redirect("/hesap"); // deneme ödeme gerektirmez

  const plan = await getPlan(slug);
  if (!plan) {
    return (
      <main className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-white">Plan bulunamadı</h1>
        <Link href="/fiyatlar" className="btn btn-primary mt-5">Fiyatlara dön</Link>
      </main>
    );
  }

  const [methods, allGames] = await Promise.all([listAvailableMethods(plan), plan.kind === "single" ? getGames() : Promise.resolve([])]);
  const paidGames = allGames.filter((g) => !g.isFree).map((g) => ({ id: g.id, title: g.title }));
  const initialGameId = allGames.find((g) => g.slug === gameSlug && !g.isFree)?.id;

  return (
    <main className="starfield min-h-screen py-10 sm:py-14">
      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
        <Link href="/fiyatlar" className="text-[0.78rem] text-white/40 hover:text-white">← Fiyatlara dön</Link>
        <div className="mt-3 grid gap-6 lg:grid-cols-[1fr_0.72fr] lg:items-start">
          <CheckoutForm
            plan={{ slug: plan.slug, name: plan.name, interval: plan.interval, durationDays: plan.durationDays, kind: plan.kind }}
            methods={methods}
            games={paidGames}
            initialGameId={initialGameId}
            verified={Boolean(user.emailVerifiedAt)}
          />
          <aside className="space-y-4">
            <div className="card p-5">
              <h2 className="text-sm font-bold text-white">Plan içeriği</h2>
              <ul className="mt-3 space-y-2 text-[0.8rem] text-white/55">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex gap-2"><span className="text-emerald-400">✓</span>{feature}</li>
                ))}
              </ul>
            </div>
            <div className="card p-5">
              <h2 className="text-sm font-bold text-white">Ödeme sonrası ne olur?</h2>
              <ol className="mt-3 space-y-3 text-[0.79rem] leading-relaxed text-white/50">
                <li>1. Kart ödemesi onaylanınca lisans hesabına tanımlanır.</li>
                <li>2. Havale ve kripto ödemeleri yönetici onayından sonra açılır (genellikle birkaç saat).</li>
                <li>3. Hesabım › Oyunlarım bölümünden oyunu açarsın.</li>
              </ol>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
