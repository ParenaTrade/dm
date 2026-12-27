"use client";

/**
 * Anasayfa › Yakınındaki İşletmeler (müşteri keşfi).
 * Konum izni varsa işletmeler mesafeye göre sıralanır; yoksa kullanıcıyı izne zorlamadan
 * popülerlik sıralaması gösterilir ve il/ilçe/semt/mahalle seçimi hero aramasından yapılır.
 * Kartlarda sipariş butonu YOKTUR; yalnızca işletme sayfası (ve varsa resmi web sitesi) bağlantısı vardır.
 */
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ds";
import { Icon } from "@/components/icons";
import BusinessCard, { type BusinessCardData } from "@/components/BusinessCard";
import { clearGeo, requestGeo, useGeo } from "@/lib/geo";
import {
  distanceTo,
  hasCoord,
  isBusinessOpen,
  matchesBusinessText,
  matchesCategory,
  matchesLocation,
  sortBusinesses,
} from "@/lib/businessFilter";
import type { HourRow } from "@/lib/money";

export type NearbyBiz = BusinessCardData;

const PAGE = 6;

export default function NearbyBusinesses({
  businesses,
  fallbackCover,
  hoursByBusiness = {},
}: {
  businesses: NearbyBiz[];
  fallbackCover: string;
  hoursByBusiness?: Record<string, HourRow[]>;
}) {
  const geo = useGeo();
  const [shown, setShown] = useState(PAGE);
  const active = geo.status === "granted" && geo.pos !== null;
  const search = geo.search;

  const hasFilter = Boolean(
    search.q || search.country || search.city || search.district || search.quarter || search.neighborhood || search.category,
  );

  const { rows, activeWithCoords } = useMemo(() => {
    const matched = businesses.filter(
      (b) =>
        matchesLocation(b, search) &&
        matchesCategory(b, search.category) &&
        matchesBusinessText(b, search.q),
    );
    const coordsCount = businesses.filter(hasCoord).length;
    if (active && geo.pos && coordsCount > 0) {
      return { rows: sortBusinesses(matched, "distance", geo.pos), activeWithCoords: true };
    }
    return { rows: sortBusinesses(matched, "popular", null), activeWithCoords: false };
  }, [businesses, search, active, geo.pos]);

  useEffect(() => {
    setShown(PAGE);
  }, [geo.searchSeq]);

  const visible = rows.slice(0, shown);
  const now = new Date();
  const filterParts = [
    search.q && `“${search.q}”`,
    search.category,
    [search.neighborhood, search.quarter, search.district, search.city].filter(Boolean).join(" / "),
  ].filter(Boolean);

  return (
    <section id="yerel-isletmeler" className="mx-auto mt-16 max-w-[1280px] scroll-mt-28 px-4 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-[62ch]">
          <p className="text-[0.72rem] font-bold uppercase tracking-[0.14em] text-accent">Yerel işletmeler</p>
          <h2 className="mt-1.5 font-display text-[1.7rem] font-extrabold leading-tight tracking-[-0.02em] sm:text-[2rem]">
            Yakınındaki İşletmeler
          </h2>
          <p className="mt-2 text-[0.92rem] leading-relaxed text-muted">
            {activeWithCoords
              ? "Konumuna göre en yakından uzağa sıralandı. Kartlardan işletmenin dijital vitrinini ziyaret edebilirsin."
              : "İşletmeleri keşfetmek için konumunu kullanabilir ya da yukarıdaki arama alanından il, ilçe, semt ve mahalle seçebilirsin."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {geo.status === "granted" ? (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-positive/40 bg-positive/10 px-3 py-1.5 text-[0.78rem] font-semibold text-positive">
                <Icon.pin size={13} /> Konum açık
              </span>
              <Button size="sm" variant="ghost" onClick={clearGeo}>
                Konumu kapat
              </Button>
            </>
          ) : geo.status === "asking" ? (
            <span className="text-[0.84rem] text-muted" aria-live="polite">
              Konum alınıyor…
            </span>
          ) : geo.status === "unsupported" ? null : (
            <Button size="sm" onClick={requestGeo} icon={<Icon.pin size={14} />}>
              Konumumu kullan
            </Button>
          )}
        </div>
      </div>

      {geo.status === "denied" ? (
        <p className="mb-4 rounded-[4px] border-2 border-line bg-surface px-3.5 py-2.5 text-[0.84rem] text-muted">
          Konum izni verilmedi. İstersen tarayıcı adres çubuğundan izni açabilir ya da yukarıdan il, ilçe, semt veya
          mahalle seçerek işletmeleri listeleyebilirsin.
        </p>
      ) : null}
      {active && !activeWithCoords ? (
        <p className="mb-4 rounded-[4px] border-2 border-line bg-surface px-3.5 py-2.5 text-[0.84rem] text-muted">
          İşletmelerin konum koordinatları henüz kayıtlı değil; mesafe hesaplanamadı, popüler işletmeler gösteriliyor.
        </p>
      ) : null}
      {hasFilter ? (
        <p className="mb-4 text-[0.84rem] text-muted">
          Filtre: {filterParts.join(" · ")} — {rows.length} işletme
        </p>
      ) : null}

      {rows.length === 0 ? (
        <div className="rounded-[4px] border-2 border-line bg-surface p-6 text-center">
          <p className="font-display text-[1.05rem] font-bold">Bu filtreyle eşleşen işletme bulunamadı</p>
          <p className="mt-1 text-[0.88rem] text-muted">Arama metnini veya seçtiğin konumu değiştirmeyi dene.</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((b) => {
            const km = activeWithCoords && geo.pos ? distanceTo(b, geo.pos) : null;
            return (
              <BusinessCard
                key={b.id ?? b.slug}
                b={b}
                fallbackCover={fallbackCover}
                km={km}
                open={isBusinessOpen(b.id ? hoursByBusiness[b.id] : undefined, b.country, now)}
              />
            );
          })}
        </div>
      )}

      {rows.length > shown ? (
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button variant="secondary" onClick={() => setShown((n) => n + PAGE)}>
            Daha fazla göster ({rows.length - shown})
          </Button>
          <Button variant="ghost" href="/isletmeler">
            Tüm işletmeleri gör
          </Button>
        </div>
      ) : null}
    </section>
  );
}
