"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { Game } from "@/db/schema";
import { GameCard } from "@/components/game-card";

export function GameGrid({ games, showFilters = true }: { games: Game[]; showFilters?: boolean }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Tümü");
  const [onlyFree, setOnlyFree] = useState(false);

  const categories = useMemo(
    () => ["Tümü", ...Array.from(new Set(games.map((game) => game.category)))],
    [games],
  );

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return games.filter((game) => {
      if (category !== "Tümü" && game.category !== category) return false;
      if (onlyFree && !game.isFree) return false;
      if (!normalized) return true;
      return (
        game.title.toLowerCase().includes(normalized) ||
        game.subtitle.toLowerCase().includes(normalized) ||
        game.tags.some((tag) => tag.toLowerCase().includes(normalized))
      );
    });
  }, [games, query, category, onlyFree]);

  return (
    <div>
      {showFilters && (
        <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {categories.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setCategory(item)}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                  category === item
                    ? "border-[#ff5a82]/60 bg-[#ff2d5e]/15 text-[#ff9bb3]"
                    : "border-white/10 bg-white/[0.03] text-white/55 hover:text-white"
                }`}
              >
                {item}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-xs text-white/60">
              <input
                type="checkbox"
                checked={onlyFree}
                onChange={(event) => setOnlyFree(event.target.checked)}
                className="h-3.5 w-3.5 accent-[#ff2d5e]"
              />
              Sadece ücretsiz
            </label>
            <div className="relative">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Oyun ara: fetih, mahalle…"
                className="input !w-full !rounded-full !py-2 lg:!w-64"
              />
            </div>
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="card p-10 text-center text-sm text-white/50">
          Bu filtreyle eşleşen oyun bulunamadı.{" "}
          <button type="button" onClick={() => { setQuery(""); setCategory("Tümü"); setOnlyFree(false); }} className="text-[#ff8aa5] underline">
            Filtreleri temizle
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {filtered.map((game, index) => (
            <GameCard key={game.id} game={game} index={index} />
          ))}
          <Link
            href="/fiyatlar"
            className="card card-hover hidden min-h-[220px] flex-col items-center justify-center gap-2 p-6 text-center xl:flex"
            style={{ background: "linear-gradient(160deg,#ff2d5e,#ff7a56)" }}
          >
            <span className="text-2xl font-extrabold text-white">+116</span>
            <span className="text-xs font-semibold text-white/85">Tam Erişim ile hepsi açık</span>
            <span className="mt-1 rounded-full bg-black/25 px-3 py-1 text-[0.7rem] font-semibold text-white">
              Fiyatları gör →
            </span>
          </Link>
        </div>
      )}
    </div>
  );
}
