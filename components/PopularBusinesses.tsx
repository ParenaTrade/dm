import BusinessCard from "@/components/BusinessCard";
import { Button, SectionHead } from "@/components/ds";
import { Icon } from "@/components/icons";
import { isBusinessOpen } from "@/lib/businessFilter";
import type { HourRow } from "@/lib/money";
import type { BusinessRow } from "@/lib/queries";

export type PopularItem = BusinessRow & { viewCount: number };

/**
 * Anasayfa › Popüler İşletmeler ve Markalar.
 * Sıralama gerçek verilerden gelir: öne çıkan + doğrulanmış + puan/yorum + son 30 gün gerçek
 * işletme görüntüleme olayları (bkz. listPopularBusinesses). Sahte ziyaret/puan/satış üretilmez.
 */
export default function PopularBusinesses({
  items,
  fallbackCover,
  hoursByBusiness = {},
}: {
  items: PopularItem[];
  fallbackCover: string;
  hoursByBusiness?: Record<string, HourRow[]>;
}) {
  if (items.length === 0) return null;
  const now = new Date();
  return (
    <section id="populer-isletmeler" className="mx-auto mt-16 max-w-[1280px] scroll-mt-28 px-4 sm:px-6">
      <SectionHead
        eyebrow="Popüler"
        title="Popüler İşletmeler ve Markalar"
        desc="Öne çıkan, doğrulanmış ve gerçek kullanıcı etkileşimiyle öne çıkan yerel işletmeler."
        action={
          <Button href="/isletmeler?sort=populer" variant="secondary" size="sm" iconRight={<Icon.arrowRight size={14} />}>
            Tüm işletmeler
          </Button>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {items.map((b) => (
          <BusinessCard
            key={b.id}
            b={b}
            fallbackCover={fallbackCover}
            open={isBusinessOpen(hoursByBusiness[b.id], b.country, now)}
            note={b.viewCount > 0 ? `Son 30 günde ${b.viewCount} görüntüleme` : null}
          />
        ))}
      </div>
    </section>
  );
}
