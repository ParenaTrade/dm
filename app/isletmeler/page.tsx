import { currentUser } from "@/lib/session";
import { getLocale } from "@/lib/locale";
import { PublicShell, type SessionLite } from "@/components/Shell";
import { SectionHead } from "@/components/ds";
import BusinessDirectory, { type DirectoryBusiness, type DirectoryInitial } from "@/components/BusinessDirectory";
import {
  ensureSeeded,
  getSiteMedia,
  listAllBusinessHours,
  listBusinesses,
  listCategories,
  listPopularBusinesses,
} from "@/lib/queries";
import { DEFAULT_COVER } from "@/lib/siteMedia";
import type { BusinessSort } from "@/lib/businessFilter";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "İşletmeler",
  description: "DampingVar'daki yerel işletmeleri keşfet: il, ilçe, semt, mahalle ve kategoriye göre filtrele.",
};

type SP = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

function parseSort(v: string): BusinessSort {
  const s = v.trim().toLowerCase();
  if (s === "populer" || s === "popular") return "popular";
  if (s === "puan" || s === "rating") return "rating";
  return "distance";
}

export default async function BusinessesPage({ searchParams }: { searchParams: Promise<SP> }) {
  await ensureSeeded();
  const sp = await searchParams;
  const [user, locale, media, businesses, categories, hoursByBusiness, popular] = await Promise.all([
    currentUser(),
    getLocale(),
    getSiteMedia(),
    listBusinesses(),
    listCategories(),
    listAllBusinessHours(),
    listPopularBusinesses(24),
  ]);
  const fallbackCover = media["home.cover.fallback"]?.url ?? DEFAULT_COVER;
  const session: SessionLite = user
    ? { id: user.id, name: user.name, email: user.email, role: user.role, businessId: user.businessId, referralCode: user.referralCode }
    : null;

  const items: DirectoryBusiness[] = businesses.map((b) => ({
    id: b.id,
    slug: b.slug,
    name: b.name,
    category: b.category,
    subCategory: b.subCategory,
    description: b.description,
    country: b.country,
    city: b.city,
    district: b.district,
    quarter: b.quarter,
    neighborhood: b.neighborhood,
    lat: b.lat,
    lng: b.lng,
    rating: b.rating,
    reviewCount: b.reviewCount,
    verified: b.verified,
    featured: b.featured,
    createdAt: b.createdAt,
    logoText: b.logoText,
    coverImage: b.coverImage,
    website: b.website,
  }));

  const viewCounts: Record<string, number> = {};
  for (const p of popular) viewCounts[p.id] = p.viewCount;

  const initial: DirectoryInitial = {
    q: first(sp.q),
    category: first(sp.kategori),
    sort: parseSort(first(sp.sort)),
    location: {
      country: first(sp.il),
      city: first(sp.sehir),
      district: first(sp.ilce),
      quarter: first(sp.semt),
      neighborhood: first(sp.mahalle),
    },
  };

  return (
    <PublicShell user={session} lang={locale.lang} currency={locale.currency} country={locale.country}>
      <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-6">
        <SectionHead
          eyebrow="İşletmeler"
          title="Tüm işletmeleri keşfet"
          desc="İl, ilçe, semt, mahalle, kategori ve işletme adına göre filtrele; yakından uzağa, popülerliğe veya puana göre sırala. Kartlardan işletmenin dijital vitrinini ziyaret edebilirsin."
        />
        <BusinessDirectory
          businesses={items}
          categories={categories.map((c) => c.category)}
          fallbackCover={fallbackCover}
          hoursByBusiness={hoursByBusiness}
          viewCounts={viewCounts}
          initial={initial}
          lang={locale.lang}
        />
      </div>
    </PublicShell>
  );
}
