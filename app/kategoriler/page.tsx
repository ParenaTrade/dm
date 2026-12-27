import Link from "next/link";
import { currentUser } from "@/lib/session";
import { getLocale } from "@/lib/locale";
import { PublicShell, type SessionLite } from "@/components/Shell";
import { SectionHead } from "@/components/ds";
import { Icon } from "@/components/icons";
import { ensureSeeded, listCategories } from "@/lib/queries";
import { num } from "@/lib/money";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Kategoriler",
  description: "Restoran, market, giyim, teknoloji, hizmet ve daha fazlası: DampingVar'daki işletme kategorileri.",
};

/** Kategoriler dizini: kategoriye tıklayınca o kategorideki işletmeler listelenir. */
export default async function CategoriesPage() {
  await ensureSeeded();
  const [user, locale, categories] = await Promise.all([currentUser(), getLocale(), listCategories()]);
  const session: SessionLite = user
    ? { id: user.id, name: user.name, email: user.email, role: user.role, businessId: user.businessId, referralCode: user.referralCode }
    : null;

  return (
    <PublicShell user={session} lang={locale.lang} currency={locale.currency} country={locale.country}>
      <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-6">
        <SectionHead
          eyebrow="Kategoriler"
          title="Kategorilere göre işletmeler"
          desc="Bir kategori seç, o kategorideki işletmeleri keşfet."
        />
        {categories.length === 0 ? (
          <div className="rounded-[4px] border-2 border-line bg-surface p-8 text-center">
            <p className="font-display text-[1.1rem] font-bold">Henüz kayıtlı kategori yok</p>
            <p className="mt-1.5 text-[0.88rem] text-muted">İşletmeler eklendikçe kategoriler burada listelenir.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {categories.map((c) => (
              <Link
                key={c.category}
                href={`/isletmeler?kategori=${encodeURIComponent(c.category)}`}
                className="card hover-lift flex items-center gap-3 p-4"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[3px] bg-accent-soft text-accent-700">
                  <Icon.tag size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-[0.98rem] font-bold capitalize text-ink">
                    {c.category}
                  </span>
                  <span className="tabular block text-[0.76rem] text-muted">{num(c.n, locale.lang)} işletme</span>
                </span>
                <Icon.chevronRight size={15} className="shrink-0 text-muted-2" />
              </Link>
            ))}
          </div>
        )}
        <div className="mt-8">
          <Link href="/isletmeler" className="link-sweep inline-flex items-center gap-1.5 text-[0.88rem] font-semibold text-accent">
            Tüm işletmeleri gör <Icon.arrowRight size={14} />
          </Link>
        </div>
      </div>
    </PublicShell>
  );
}
