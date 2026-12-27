"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ds";
import { clearGeo, requestGeo, setLocalSearch, useGeo } from "@/lib/geo";
import {
  EMPTY_LOCATION,
  countryLabel,
  locationOptions,
  type BusinessLocation,
  type LocationSelection,
} from "@/lib/businessFilter";
import { makeT } from "@/lib/i18n";
import type { Lang } from "@/lib/money";

const SELECT_CLS =
  "h-11 w-full rounded-[3px] border border-white/10 bg-ink/60 px-2.5 text-[0.85rem] text-white focus:border-accent focus:outline-none disabled:opacity-45";

/** Hero arama formu: işletme adı + kategori + bağlı (chained) ülke/il/ilçe/semt/mahalle filtreleri. */
export default function HomeSearch({
  placeholder,
  businesses,
  categories,
  lang = "tr",
}: {
  placeholder: string;
  businesses: BusinessLocation[];
  categories: string[];
  lang?: Lang;
}) {
  const t = makeT(lang);
  const router = useRouter();
  const geo = useGeo();
  const geoOn = geo.status === "granted";
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [sel, setSel] = useState<LocationSelection>(EMPTY_LOCATION);

  const opts = useMemo(() => locationOptions(businesses, sel), [businesses, sel]);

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

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const p = new URLSearchParams();
    if (q.trim()) p.set("q", q.trim());
    if (category) p.set("kategori", category);
    if (sel.country) p.set("il", sel.country);
    if (sel.city) p.set("sehir", sel.city);
    if (sel.district) p.set("ilce", sel.district);
    if (sel.quarter) p.set("semt", sel.quarter);
    if (sel.neighborhood) p.set("mahalle", sel.neighborhood);
    void fetch("/api/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind: "filter_used",
        meta: { q, kategori: category, ...sel },
      }),
    }).catch(() => undefined);

    // Konum açıksa: aynı sayfadaki "Yakınındaki İşletmeler" listesi filtreyi uygular (mesafeye göre sıralı).
    if (geoOn) {
      setLocalSearch({
        q: q.trim(),
        country: sel.country,
        city: sel.city,
        district: sel.district,
        quarter: sel.quarter,
        neighborhood: sel.neighborhood,
        category,
      });
      document.getElementById("yerel-isletmeler")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    // Konum yoksa /isletmeler kataloğuna filtrelerle git (konum izni zorunlu değil).
    const qs = p.toString();
    router.push(qs ? `/isletmeler?${qs}` : "/isletmeler");
  }

  return (
    <form onSubmit={submit} className="rounded-[4px] border border-white/15 bg-surface/[0.07] p-2 backdrop-blur-sm">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="relative flex-1">
          <span className="sr-only">{t("home.search.business")}</span>
          <Icon.search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/45" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={placeholder}
            className="h-12 w-full rounded-[3px] border border-white/10 bg-ink/60 pl-10 pr-3 text-[0.92rem] text-white placeholder:text-white/40 focus:border-accent focus:outline-none"
          />
        </label>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label={t("home.search.category")}
          className="h-12 rounded-[3px] border border-white/10 bg-ink/60 px-3 text-[0.88rem] capitalize text-white focus:border-accent focus:outline-none"
        >
          <option value="">{t("home.search.all")} · {t("home.search.category")}</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="h-12 shrink-0 rounded-[3px] bg-accent px-6 text-[0.88rem] font-semibold text-white transition-colors hover:bg-accent-600"
        >
          {t("home.search.submit")}
        </button>
      </div>

      {/* Bağlı konum filtreleri: Ülke → İl → İlçe → Semt → Mahalle (yalnızca gerçek veri varsa dolar) */}
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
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

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1 pb-0.5 text-[0.8rem]">
        {geoOn ? (
          <>
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              <Icon.pin size={13} className="text-accent" /> {t("home.search.geoOn")}
            </span>
            <button type="button" onClick={clearGeo} className="text-white/70 underline-offset-2 hover:text-white hover:underline">
              {t("home.search.geoOff")}
            </button>
          </>
        ) : geo.status === "asking" ? (
          <span className="text-white/70" aria-live="polite">
            Konum alınıyor…
          </span>
        ) : geo.status === "unsupported" ? null : (
          <button type="button" onClick={requestGeo} className="inline-flex items-center gap-1.5 font-semibold text-white/85 hover:text-white">
            <Icon.pin size={13} className="text-accent" /> {t("home.search.geoUse")}
          </button>
        )}
        {geo.status === "denied" ? <span className="text-white/60">{t("home.search.geoDenied")}</span> : null}
      </div>
    </form>
  );
}
