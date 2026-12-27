import { Suspense } from "react";
import { currentUser } from "@/lib/session";
import { getLocale } from "@/lib/locale";
import { PublicShell, type SessionLite } from "@/components/Shell";
import { ToastProvider, SectionHead } from "@/components/ds";
import Discovery, { DiscoverySkeleton } from "@/components/discovery";
import { campInitialFromParams } from "@/lib/campaignFilter";
import { ensureSeeded, getCustomerData, listCampaignCards, trackEvent } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Kampanyalar",
  description: "İşletmelerin güncel aktif kampanyalarını keşfet: kampanya kategorisi, il, ilçe, semt, mahalle, işletme adı, kampanya türü ve geçerlilik tarihine göre filtrele.",
};

type SP = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await ensureSeeded();
  const sp = await searchParams;
  const [user, locale, campaigns] = await Promise.all([currentUser(), getLocale(), listCampaignCards({ limit: 80 })]);
  const initial = campInitialFromParams(sp);
  await trackEvent("filter_used", {
    meta: {
      q: initial.initialQuery,
      kategori: initial.initialCategory,
      sehir: initial.initialCity,
      ilce: initial.initialDistrict,
      semt: initial.initialQuarter,
      mahalle: initial.initialNeighborhood,
      tur: initial.initialType,
      gecerlilik: initial.initialValidity,
      userId: user?.id ?? null,
    },
  });
  const saved = user?.role === "CUSTOMER" ? (await getCustomerData(user.id)).savedIds : [];

  const session: SessionLite = user
    ? { id: user.id, name: user.name, email: user.email, role: user.role, businessId: user.businessId, referralCode: user.referralCode }
    : null;

  return (
    <PublicShell user={session} lang={locale.lang} currency={locale.currency} country={locale.country}>
      <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-6">
        <SectionHead
          eyebrow="Kampanyalar"
          title="Aktif kampanyalar"
          desc="İşletmelerin yayındaki güncel kampanyalarını kampanya kategorisi, il, ilçe, semt, mahalle, işletme adı, kampanya türü ve geçerlilik tarihine göre filtrele. Kartlara tıklayarak kampanya koşullarını, işletme profilini ve işletmenin kendi web sitesini inceleyebilirsin."
        />
        <ToastProvider>
          <Suspense fallback={<DiscoverySkeleton />}>
            <Discovery
              campaigns={campaigns}
              lang={locale.lang}
              currency={locale.currency}
              initialQuery={initial.initialQuery}
              initialCategory={initial.initialCategory}
              initialCity={initial.initialCity}
              initialDistrict={initial.initialDistrict}
              initialQuarter={initial.initialQuarter}
              initialNeighborhood={initial.initialNeighborhood}
              initialType={initial.initialType}
              initialValidity={initial.initialValidity}
              savedIds={saved}
              userId={user?.id ?? null}
            />
          </Suspense>
        </ToastProvider>
      </div>
    </PublicShell>
  );
}
