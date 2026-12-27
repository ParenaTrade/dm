"use client";

/**
 * /isletmeler — ana işletme kataloğu.
 * Filtreler: işletme adı, kategori ve bağlı (chained) Ülke → İl → İlçe → Semt → Mahalle.
 * Sıralama: yakından uzağa (konum izni varsa), popülerliğe göre (gerçek veriler), puana göre.
 * Kartlarda sipariş butonu/popup'ı YOKTUR; yalnızca işletme profili ve varsa resmi web sitesi bağlantısı vardır.
 */
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ds";
import { Icon } from "@/components/icons";
import BusinessCard, { type BusinessCardData } from "@/components/BusinessCard";
import { requestGeo, clearGeo, useGeo } from "@/lib/geo";
import {
  EMPTY_LOCATION,
  countryLabel,
  distanceTo,
  hasCoord,
  isBusinessOpen,
  locationOptions,
  matchesBusinessText,
  matchesCategory,
  matchesLocation,
  sortBusinesses,
  type BusinessSort,
  type LocationSelection,
} from "@/lib/businessFilter";
import { makeT } from "@/lib/i18n";
import type { HourRow, Lang } from "@/lib/money";

export type DirectoryBusiness = BusinessCardData;

const PAGE = 12;

const SELECT_CLS =
  "h-11 w-full rounded-[3px] border border-line bg-canvas px-2.5 text-[0.86rem] text-ink focus:border-accent focus:bg-surface focus:outline-none disabled:opacity-50";

export type DirectoryInitial = {
  q: string;
  category: string;
  sort: BusinessSort;
  location: LocationSelection;
};

export default function BusinessDirectory({
  businesses,
  categories,
  fallbackCover,
  hoursByBusiness = {},
  viewCounts = {},
  initial,
  lang = "tr",
}: {
  businesses: DirectoryBusiness[];
  categories: string[];
  fallbackCover: string;
  hoursByBusiness?: Record<string, HourRow[]>;
  viewCounts?: Record<string, number>;
  initial: DirectoryInitial;
  lang?: Lang;
}) {
  const t = makeT(lang);
  const geo = useGeo();
  const pos = geo.status === "granted" ? geo.pos : null;

  const [q, setQ] = useState(initial.q);
  const [category, setCategory] = useState(initial.category);
  const [sel, setSel] = useState<LocationSelection>(initial.location);
  const [sort, setSort] = useState<BusinessSort>(initial.sort);
  const [shown, setShown] = useState(PAGE);

  const opts = useMemo(() => locationOptions(businesses, sel), [businesses, sel]);

  const rows = useMemo(() => {
    const filtered = businesses.filter(
      (b) => matchesLocation(b, sel) && matchesCategory(b, category) && matchesBusinessText(b, q),
    );
    return sortBusinesses(filtered, sort, pos, viewCounts);
  }, [businesses, sel, category, q, sort, pos, viewCounts]);

  useEffect(() => {
    setShown(PAGE);
  }, [q, category, sel, sort, pos]);

  const hasFilter = Boolean(
    q.trim() || category || sel.country || sel.city || sel.district || sel.quarter || sel.neighborhood,
  );
  const distanceWanted = sort === "distance";
  const distanceReady = distanceWanted && pos !== null;
  const coordCount = useMemo(() => businesses.filter(hasCoord).length, [businesses]);

  function pick(level: keyof LocationSelection, value: string) {
    setSel((prev) => {
      const next: LocationSelection = { ...prev, [level]: value };
      if (level === "country") next.city = next.district = next.quarter = next.neighborhood = "";
      if (level === "city") next.district = next.quarter = next.neighborhood = "";
      if (level === "district") next.quarter = next.neighborhood = "";
      if (level === "quarter") next.neighborhood = "";
      return next;
    });
  }

  function reset() {
    setQ("");
    setCategory("");
    setSel(EMPTY_LOCATION);
  }

  const visible = rows.slice(0, shown);
  const now = new Date();

  return (
    <div>
      {/* ------------------------------- FİLTRELER ------------------------------- */}
      <div className="card mb-5 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <label className="relative flex-1">
            <span className="sr-only">{t("home.search.business")}</span>
            <Icon.search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={`${t("home.search.business")} ara…`}
              className="h-11 w-full rounded-[3px] border border-line bg-canvas pl-10 pr-3 text-[0.92rem] text-ink placeholder:text-muted-2 focus:border-accent focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/15"
            />
          </label>

          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label={t("home.search.category")}
              className="h-11 rounded-[3px] border border-line bg-surface px-3 text-[0.86rem] font-medium capitalize text-ink-700 focus:border-accent focus:outline-none"
            >
              <option value="">{t("home.search.all")} · {t("home.search.category")}</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as BusinessSort)}
              aria-label="Sıralama"
              className="h-11 rounded-[3px] border border-line bg-surface px-3 text-[0.86rem] font-medium text-ink-700 focus:border-accent focus:outline-none"
            >
              <option value="distance">Yakından uzağa</option>
              <option value="popular">Popülerliğe göre</option>
              <option value="rating">Puana göre</option>
            </select>
          </div>
        </div>

        {/* Bağlı konum filtreleri: Ülke → İl → İlçe → Semt → Mahalle */}
        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line-soft pt-3 sm:grid-cols-3 lg:grid-cols-5">
          <select
            value={sel.country}
            onChange={(e) => pick("country", e.target.value)}
            aria-label={t("home.search.country")}
            disabled={opts.countries.length === 0}
            className={SELECT_CLS}
          >
            <option value="">{t("home.search.country")}: {t("home.search.all")}</option>
            {opts.countries.map((c) => (
              <option key={c} value={c}>
                {countryLabel(c)}
              </option>
            ))}
          </select>
          <select
            value={sel.city}
            onChange={(e) => pick("city", e.target.value)}
            aria-label={t("home.search.city")}
            disabled={opts.cities.length === 0}
            className={SELECT_CLS}
          >
            <option value="">{t("home.search.city")}: {t("home.search.all")}</option>
            {opts.cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={sel.district}
            onChange={(e) => pick("district", e.target.value)}
            aria-label={t("home.search.district")}
            disabled={opts.districts.length === 0}
            className={SELECT_CLS}
          >
            <option value="">{t("home.search.district")}: {t("home.search.all")}</option>
            {opts.districts.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={sel.quarter}
            onChange={(e) => pick("quarter", e.target.value)}
            aria-label={t("home.search.quarter")}
            disabled={opts.quarters.length === 0}
            title={opts.quarters.length === 0 ? "Bu bölge için kayıtlı semt verisi yok" : undefined}
            className={SELECT_CLS}
          >
            <option value="">{t("home.search.quarter")}: {t("home.search.all")}</option>
            {opts.quarters.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={sel.neighborhood}
            onChange={(e) => pick("neighborhood", e.target.value)}
            aria-label={t("home.search.neighborhood")}
            disabled={opts.neighborhoods.length === 0}
            title={opts.neighborhoods.length === 0 ? "Bu bölge için kayıtlı mahalle verisi yok" : undefined}
            className={SELECT_CLS}
          >
            <option value="">{t("home.search.neighborhood")}: {t("home.search.all")}</option>
            {opts.neighborhoods.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {/* Konum durumu — izin zorunlu değil */}
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line-soft pt-3 text-[0.82rem]">
          {geo.status === "granted" ? (
            <>
              <span className="inline-flex items-center gap-1.5 font-semibold text-positive">
                <Icon.pin size={13} /> Konum açık
              </span>
              <button type="button" onClick={clearGeo} className="text-muted underline-offset-2 hover:text-ink hover:underline">
                {t("home.search.geoOff")}
              </button>
            </>
          ) : geo.status === "asking" ? (
            <span className="text-muted" aria-live="polite">
              Konum alınıyor…
            </span>
          ) : (
            <button
              type="button"
              onClick={requestGeo}
              className="inline-flex items-center gap-1.5 font-semibold text-accent underline-offset-2 hover:underline"
            >
              <Icon.pin size={13} /> {t("home.search.geoUse")} · yakından uzağa sırala
            </button>
          )}
          {geo.status === "denied" ? <span className="text-muted">{t("home.search.geoDenied")}</span> : null}
          {distanceWanted && !pos ? (
            <span className="text-muted">
              {coordCount === 0
                ? "İşletmelerin konum koordinatları henüz kayıtlı değil; popülerlik sıralaması uygulanıyor."
                : "Mesafeye göre sıralamak için konumunu kullan ya da il/ilçe/semt/mahalle seç. Şu an popülerlik sıralaması uygulanıyor."}
            </span>
          ) : null}
        </div>
      </div>

      {/* -------------------------------- SONUÇLAR ------------------------------- */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[0.86rem] text-muted">
          <span className="tabular font-semibold text-ink">{rows.length}</span> işletme
          {q.trim() ? <span className="text-muted-2"> · “{q.trim()}”</span> : null}
          {distanceReady ? <span className="text-muted-2"> · yakından uzağa</span> : null}
        </p>
        {hasFilter ? (
          <Button size="sm" variant="ghost" onClick={reset} icon={<Icon.refresh size={14} />}>
            {t("common.clearFilters")}
          </Button>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-[4px] border-2 border-line bg-surface p-8 text-center">
          <p className="font-display text-[1.1rem] font-bold">Bu filtrelerle eşleşen işletme bulunamadı</p>
          <p className="mt-1.5 text-[0.88rem] text-muted">
            Arama terimini değiştirmeyi veya daha az filtre uygulamayı dene.
          </p>
          <Button variant="secondary" size="sm" className="mt-4" onClick={reset}>
            {t("common.clearFilters")}
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((b) => (
            <BusinessCard
              key={b.id ?? b.slug}
              b={b}
              fallbackCover={fallbackCover}
              km={pos ? distanceTo(b, pos) : null}
              open={isBusinessOpen(b.id ? hoursByBusiness[b.id] : undefined, b.country, now)}
            />
          ))}
        </div>
      )}

      {rows.length > shown ? (
        <div className="mt-6 text-center">
          <Button variant="secondary" onClick={() => setShown((n) => n + PAGE)}>
            Daha fazla göster ({rows.length - shown})
          </Button>
        </div>
      ) : null}
    </div>
  );
}
