import Link from "next/link";
import { Badge, Button } from "@/components/ds";
import { Icon } from "@/components/icons";
import { externalUrl, formatDistanceKm, locationChain, type BusinessLocation } from "@/lib/businessFilter";

/** Kart verisi: işletme listesi/filtreleri için gerekli alanlar (gerçek veri; demo alan yok). */
export type BusinessCardData = BusinessLocation & {
  logoText?: string | null;
  coverImage?: string | null;
  website?: string | null;
};

/**
 * İşletme keşif kartı: kapak/logo, ad, kategori, konum zinciri, puan + değerlendirme,
 * doğrulanmış işareti, açık/kapalı, mesafe ve "İşletme sayfasını ziyaret et" butonu.
 * Sipariş butonu YOKTUR; isteğe bağlı resmi web sitesi bağlantısı dışarı açılır.
 */
export default function BusinessCard({
  b,
  fallbackCover,
  km = null,
  open = null,
  note = null,
  className = "",
}: {
  b: BusinessCardData;
  fallbackCover: string;
  km?: number | null;
  open?: boolean | null;
  /** Kartta gösterilecek gerçek etkileşim notu (örn. "Son 30 günde 12 görüntüleme"). */
  note?: string | null;
  className?: string;
}) {
  const href = `/isletme/${b.slug}`;
  const chain = locationChain(b) || [b.district, b.city].filter(Boolean).join(", ");
  const web = externalUrl(b.website);
  const mark = (b.logoText ?? "").trim() || b.name.slice(0, 2).toLocaleUpperCase("tr-TR");

  return (
    <article className={`card hover-lift group flex flex-col overflow-hidden p-0 ${className}`}>
      <Link href={href} className="block" aria-label={`${b.name} — işletme sayfasını ziyaret et`}>
        <div className="relative h-36 overflow-hidden bg-canvas-2">
          <img
            src={b.coverImage || fallbackCover}
            alt={b.name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-ink/55 via-transparent to-transparent" />
          <span className="absolute left-3 top-3 max-w-[60%] truncate rounded-full bg-surface/95 px-2.5 py-1 text-[0.68rem] font-semibold capitalize text-ink">
            {b.subCategory ?? b.category}
          </span>
          {km != null ? (
            <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-ink/80 px-2 py-1 text-[0.68rem] font-semibold text-white backdrop-blur-sm">
              <Icon.pin size={11} className="text-accent" />
              {formatDistanceKm(km)}
            </span>
          ) : null}
        </div>

        <div className="flex gap-3 px-4 pt-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[4px] border-2 border-ink bg-canvas font-display text-[0.74rem] font-extrabold uppercase text-ink">
            {mark}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h3 className="truncate font-display text-[1.02rem] font-bold leading-snug group-hover:text-accent">
                {b.name}
              </h3>
              {b.verified ? (
                <span title="Doğrulanmış işletme" className="shrink-0">
                  <Icon.verified size={15} className="text-positive" />
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 truncate text-[0.8rem] capitalize text-muted">{b.subCategory ?? b.category}</p>
          </div>
        </div>

        <div className="px-4 pb-4">
          <p className="mt-2 flex items-start gap-1.5 text-[0.8rem] leading-snug text-muted">
            <Icon.pin size={13} className="mt-0.5 shrink-0 text-accent" />
            <span className="line-clamp-2">{chain}</span>
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {b.reviewCount ? (
              <span className="inline-flex items-center gap-1 text-[0.8rem] font-semibold text-ink">
                <span className="text-accent">★</span> {b.rating.toFixed(1)}
                <span className="font-normal text-muted">({b.reviewCount} değerlendirme)</span>
              </span>
            ) : (
              <span className="text-[0.8rem] text-muted">Henüz değerlendirme yok</span>
            )}
            {open === true ? (
              <Badge tone="positive">Açık</Badge>
            ) : open === false ? (
              <Badge tone="neutral">Kapalı</Badge>
            ) : null}
            {b.featured ? <Badge tone="accent">Öne çıkan</Badge> : null}
          </div>
          {note ? <p className="mt-1.5 text-[0.72rem] text-muted-2">{note}</p> : null}
        </div>
      </Link>

      <div className="mt-auto flex items-center gap-2 border-t border-line-soft p-3">
        <Button href={href} size="sm" className="flex-1">
          İşletme sayfasını ziyaret et
        </Button>
        {web ? (
          <a
            href={web}
            target="_blank"
            rel="noopener noreferrer"
            title="İşletmenin resmi web sitesi"
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[3px] border-2 border-ink/25 bg-surface px-2.5 text-[0.78rem] font-semibold text-ink transition-colors hover:border-ink"
          >
            <Icon.external size={13} />
            <span className="hidden sm:inline">Web sitesi</span>
          </a>
        ) : null}
      </div>
    </article>
  );
}
