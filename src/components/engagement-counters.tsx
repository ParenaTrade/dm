"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { formatTr, METRICS, type EngagementSnapshot, type EngagementTotals, type Metric } from "@/lib/engagement-shared";

const POLL_MS = 60_000;
const MAX_BACKOFF_MS = 300_000;
const STORAGE_KEY = "tikbox:engagement:v1";
const FIRST_MS = 1800; // sıfırdan hedefe
const UPDATE_MS = 1100; // sonraki güncellemelerde yumuşak geçiş

type Shown = { totals: EngagementTotals; updatedAt: string | null };

const CARDS: { metric: Metric; label: string; primary?: boolean }[] = [
  { metric: "likes", label: "Toplam Beğeni", primary: true },
  { metric: "comments", label: "Toplam Yorum" },
  { metric: "followers", label: "Yeni Takipçi" },
];

function readCache(): Shown | null {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Shown | null;
    if (!raw || typeof raw !== "object" || !raw.totals) return null;
    const totals = {} as EngagementTotals;
    for (const metric of METRICS) {
      const value = raw.totals[metric];
      totals[metric] = typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
    }
    return METRICS.some((metric) => totals[metric] !== null) ? { totals, updatedAt: raw.updatedAt ?? null } : null;
  } catch {
    return null;
  }
}

function writeCache(value: Shown | null) {
  try {
    if (value) localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* gizli mod / kota: önemli değil */
  }
}

/** 0'dan (ya da mevcut değerden) hedefe yumuşak sayma. replayKey değişince baştan oynar. */
function useCountUp(target: number | null, active: boolean, replayKey: number): number {
  const [value, setValue] = useState(0);
  const current = useRef(0);
  const frame = useRef(0);
  const lastReplay = useRef(replayKey);

  useEffect(() => {
    if (target === null || !active) return;
    if (lastReplay.current !== replayKey) {
      lastReplay.current = replayKey;
      current.current = 0;
    }
    const from = current.current;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = from === 0 ? FIRST_MS : UPDATE_MS;
    const start = performance.now();

    const tick = (now: number) => {
      const progress = reduce || from === target ? 1 : Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3); // easeOutCubic
      const next = Math.round(from + (target - from) * eased);
      current.current = next;
      setValue(next);
      if (progress < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [target, active, replayKey]);

  return value;
}

function Counter({
  target,
  active,
  replayKey,
  primary,
}: {
  target: number | null;
  active: boolean;
  replayKey: number;
  primary?: boolean;
}) {
  const shown = useCountUp(target, active, replayKey);
  if (target === null) {
    return (
      <p className="eng-num font-extrabold tracking-tight text-white/30" aria-label="Henüz veri yok">
        —
      </p>
    );
  }
  const parts = formatTr(shown).split(".");
  return (
    <p className={`eng-num font-extrabold tracking-tight ${primary ? "text-[#ff4d6d]" : "text-white"}`}>
      <span className="sr-only">{formatTr(target)}</span>
      <span aria-hidden="true">
        {parts.map((part, index) => (
          <Fragment key={index}>
            {index > 0 && <span className="opacity-45">.</span>}
            {part}
          </Fragment>
        ))}
      </span>
    </p>
  );
}

function formatUpdated(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Istanbul" }).format(date);
}

export function EngagementCounters({ initial }: { initial: EngagementSnapshot | null }) {
  const [shown, setShown] = useState<Shown | null>(
    initial?.available ? { totals: initial.totals, updatedAt: initial.updatedAt } : null,
  );
  const [offline, setOffline] = useState(false);
  const [active, setActive] = useState(false);
  const [replay, setReplay] = useState(0);
  const root = useRef<HTMLElement>(null);

  // Bölüm görünür olunca say (sayfa açıldığında zaten görünüyorsa hemen).
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    if (!("IntersectionObserver" in window)) {
      const id = requestAnimationFrame(() => setActive(true));
      return () => cancelAnimationFrame(id);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setActive(true);
          observer.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Tarayıcı "geri/ileri" önbelleğinden dönülünce animasyon yeniden oynasın.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setReplay((value) => value + 1);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  // Periyodik güncelleme: hata olursa son başarılı değerler (bellek / localStorage) kalır, aralık uzar.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    let busy = false;
    let stopped = false;

    async function poll() {
      clearTimeout(timer);
      if (busy || stopped || document.hidden) return;
      busy = true;
      try {
        const response = await fetch("/api/engagement", { cache: "no-store", signal: AbortSignal.timeout(10_000) });
        if (!response.ok) throw new Error(String(response.status));
        const data = (await response.json()) as EngagementSnapshot & { ok?: boolean };
        if (!data.ok || !data.totals) throw new Error("geçersiz yanıt");
        failures = 0;
        if (!stopped) {
          setOffline(false);
          const next = data.available ? { totals: data.totals, updatedAt: data.updatedAt } : null;
          setShown(next);
          writeCache(next);
        }
      } catch {
        failures += 1;
        if (!stopped) {
          setOffline(true);
          setShown((previous) => previous ?? readCache());
        }
      }
      busy = false;
      if (!stopped) timer = setTimeout(poll, Math.min(POLL_MS * 2 ** failures, MAX_BACKOFF_MS));
    }

    if (initial?.available) {
      writeCache({ totals: initial.totals, updatedAt: initial.updatedAt });
      timer = setTimeout(poll, POLL_MS);
    } else {
      void poll();
    }
    document.addEventListener("visibilitychange", poll);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [initial]);

  const updated = formatUpdated(shown?.updatedAt ?? null);
  const note = !shown
    ? "Veriler toplanıyor. Gerçek istatistikler hazır olduğunda burada görünecek."
    : offline
      ? "Bağlantı kurulamadı — son alınan değerler gösteriliyor."
      : updated
        ? `Son güncelleme: ${updated}`
        : null;

  return (
    <section ref={root} aria-labelledby="etkilesim-baslik" className="relative mx-auto w-full max-w-7xl px-4 pt-12 sm:px-6 sm:pt-16">
      <p id="etkilesim-baslik" className="flex items-center justify-center gap-2.5 text-center text-[0.68rem] font-bold uppercase tracking-[0.2em] text-white/55 sm:text-xs">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#ff3b5c] shadow-[0_0_10px_rgba(255,59,92,0.7)]" aria-hidden="true" />
        YAYINCILARIN TİKBOX OYUNLARIYLA ALDIĞI ETKİLEŞİM
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-[1.35fr_1fr_1fr] sm:gap-5">
        {CARDS.map((card) => (
          <div
            key={card.metric}
            className={`eng-card rounded-3xl border bg-[#0d0b14]/75 p-5 text-center backdrop-blur-sm transition duration-300 hover:-translate-y-0.5 sm:p-7 ${
              card.primary
                ? "border-[#ff3d68]/45 shadow-[0_0_44px_-20px_rgba(255,45,94,0.75)] hover:border-[#ff3d68]/75 hover:shadow-[0_0_52px_-18px_rgba(255,45,94,0.85)]"
                : "border-white/10 hover:border-white/25 hover:bg-white/[0.04]"
            }`}
          >
            <div className="eng-box">
              <Counter target={shown?.totals[card.metric] ?? null} active={active} replayKey={replay} primary={card.primary} />
              <p className="mt-1.5 text-[0.8rem] text-white/55 sm:text-sm">{card.label}</p>
            </div>
          </div>
        ))}
      </div>

      {note && <p className="mt-4 text-center text-[0.72rem] text-white/35" role="status">{note}</p>}
    </section>
  );
}
