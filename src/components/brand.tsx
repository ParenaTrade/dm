import Link from "next/link";
import type { ReactNode } from "react";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="relative grid h-9 w-9 place-items-center rounded-[11px] bg-gradient-to-br from-[#ff2d5e] via-[#ff4a63] to-[#ff7a56] shadow-[0_8px_22px_-10px_rgba(255,45,94,0.9)]">
        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
          <path d="M13.6 3h2.6c.2 1.6 1.1 3 2.6 3.6l.9.3V9.4a7.3 7.3 0 0 1-3.5-1v6.4a5.9 5.9 0 1 1-5.9-5.9c.3 0 .6 0 .9.1v2.7a3.2 3.2 0 1 0 2.3 3.1V3Z" fill="#fff" />
        </svg>
      </span>
      {!compact && (
        <span className="text-[1.35rem] font-extrabold tracking-tight text-white">
          Tik<span className="text-white/70">Max</span>
        </span>
      )}
    </span>
  );
}

export function LiveBadge({ label = "CANLI" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-gradient-to-r from-[#ff2d5e] to-[#ff5c7d] px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-wide text-white shadow-lg">
      <span className="h-1.5 w-1.5 rounded-full bg-white/90" />
      {label}
    </span>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  center = true,
}: {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  center?: boolean;
}) {
  return (
    <div className={`max-w-2xl ${center ? "mx-auto text-center" : ""}`}>
      {eyebrow && (
        <p className="mb-3 text-[0.7rem] font-bold uppercase tracking-[0.28em] text-white/40">{eyebrow}</p>
      )}
      <h2 className="text-balance text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl">
        {title}
      </h2>
      {description && <p className="mt-4 text-sm leading-relaxed text-white/55 sm:text-base">{description}</p>}
    </div>
  );
}

export function AvatarBubble({
  name,
  accent = "#ff3d68",
  size = 44,
}: {
  name: string;
  accent?: string;
  size?: number;
}) {
  const initials = name.replace(/^@/, "").slice(0, 2).toUpperCase();
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full border border-white/15 font-bold text-white/90"
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 30% 25%, ${accent}, #1b1226 78%)`,
        fontSize: size * 0.34,
      }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

export function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    active: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
    trial: "border-sky-400/30 bg-sky-400/10 text-sky-300",
    canceled: "border-white/15 bg-white/5 text-white/60",
    expired: "border-white/15 bg-white/5 text-white/50",
    paid: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
    free: "border-sky-400/30 bg-sky-400/10 text-sky-300",
    open: "border-amber-400/30 bg-amber-400/10 text-amber-200",
  };
  const labels: Record<string, string> = {
    active: "Aktif",
    trial: "Deneme",
    canceled: "İptal",
    expired: "Süresi bitti",
    paid: "Ödendi",
    free: "Ücretsiz",
    open: "Açık",
  };
  return (
    <span className={`chip ${map[status] ?? "border-white/15 bg-white/5 text-white/60"}`}>
      {labels[status] ?? status}
    </span>
  );
}

export function CtaPair() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
      <Link href="/fiyatlar" className="btn btn-primary w-full sm:w-auto">
        Oyunları keşfet
      </Link>
      <Link href="/#nasil-calisir" className="btn btn-ghost w-full sm:w-auto">
        <span className="grid h-5 w-5 place-items-center rounded-full bg-white/15 text-[0.55rem]">▶</span>
        Yayında nasıl görünür?
      </Link>
    </div>
  );
}
