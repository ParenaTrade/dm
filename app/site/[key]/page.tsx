import MenuCart from "@/components/MenuCart";
import { findSite } from "@/lib/site";
import { createClient } from "@/lib/supabase/server";
import { getBusinessBySlug, orderCapacityAvailable } from "@/lib/queries";
import { currentUser } from "@/lib/session";
import { getLocale } from "@/lib/locale";
import { businessZone, isOpenNow, type Currency } from "@/lib/money";

export const dynamic = "force-dynamic";

export default async function Site({ params }: { params: Promise<{ key: string }> }) {
  const site = await findSite(decodeURIComponent((await params).key));
  if (!site) return <p className="p-8">Site kaydı okunamadı (yayında değil, ücret tarihi geçmiş ya da kayıt yok).</p>;
  const d = await getBusinessBySlug(site.businesses?.slug ?? "");
  if (!d) return <p className="p-8">İşletme kaydı okunamadı: {site.businesses?.slug ?? "slug yok"}</p>;
  const b = d.biz;
  const [user, locale, hasOrderCapacity] = await Promise.all([currentUser(), getLocale(), orderCapacityAvailable(b.id)]);
  if (user) await (await createClient()).from("site_members").upsert({ business_id: b.id, user_id: user.id }, { ignoreDuplicates: true });
  const cur = (b.currency ?? "TRY") as Currency;
  const tz = businessZone(b.country);
  const open = isOpenNow(d.hours, new Date(), tz);
  return (
    <div style={{ "--color-accent": site.brand_color, "--color-accent-600": site.brand_color } as React.CSSProperties} className="min-h-screen">
      <style>{".snow-canvas{display:none}"}</style>
      <header className="flex items-center justify-between gap-3 border-b border-line p-4">
        <strong className="font-display text-xl text-accent">{b.name}</strong>
        <nav className="flex gap-4 text-sm">{user ? <span>{user.name}</span> : <><a href="/giris?next=/">Giriş</a><a href="/kayit">Üye ol</a></>}</nav>
      </header>
      <main className="mx-auto max-w-5xl p-4">
        <h1 className="my-6 text-3xl font-bold">{site.headline || b.name}</h1>
        <p className="mb-3 text-sm text-muted">{open ? "Şu an açık" : "Şu an kapalı"} · {b.category}</p>
        {d.campaigns.length > 0 && (
          <ul className="mb-6 flex flex-wrap gap-2">
            {d.campaigns.map((c) => <li key={c.title} className="rounded-[4px] bg-accent px-3 py-2 text-sm font-semibold text-white">{c.title}</li>)}
          </ul>
        )}
        <MenuCart
                  business={{
                    id: b.id,
                    name: b.name,
                    district: b.district,
                    modes: { gelAl: b.modeGelAl, rezerve: b.modeRezerve, paketServis: b.modePaketServis },
                    acceptingOrders: b.acceptingOrders && hasOrderCapacity,
                    kdvRate: b.kdvRate,
                    deliveryRadiusKm: b.deliveryRadiusKm,
                    openNow: open,
                    timeZone: tz,
                    hours: d.hours.map((h) => ({ dayOfWeek: h.dayOfWeek, opensAt: h.opensAt, closesAt: h.closesAt, closed: h.closed })),
                  }}
                  products={d.products.filter((p) => p.active).map((p) => ({
                    id: p.id, name: p.name, description: p.description, priceCents: p.priceCents,
                    discountPriceCents: p.discountPriceCents, deliveryPriceCents: p.deliveryPriceCents,
                    options: p.options, kdvRate: p.kdvRate, category: p.category, imageUrl: p.imageUrl,
                  }))}
                  campaigns={d.campaigns.map((c) => ({ title: c.title, discountPercent: c.discountPercent, discountAmountCents: c.discountAmountCents, minBasketCents: c.minBasketCents, startsAt: c.startsAt, endsAt: c.endsAt, serviceMode: c.serviceMode, serviceModes: c.serviceModes, paymentScope: c.paymentScope }))}
                  user={user ? { name: user.name, phone: user.phone, address: user.address } : null}
                  currency={cur}
                  lang={locale.lang}
                />
      </main>
      <footer className="border-t border-line p-4 text-sm text-muted">
        <p>{[b.name, b.address, b.phone].filter(Boolean).join(" · ")}</p>
        {site.etbis_no && <p>ETBİS: {site.etbis_no}</p>}
      </footer>
    </div>
  );
}
