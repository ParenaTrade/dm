import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { liveStreamers } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { Logo } from "@/components/brand";
import { HeaderMobile } from "@/components/header-mobile";

const NAV = [
  { href: "/oyunlar", label: "Oyunlar" },
  { href: "/#kurulum", label: "Kurulum" },
  { href: "/#nasil-calisir", label: "Rehber" },
  { href: "/#sss", label: "Sık sorulanlar" },
  { href: "/destek", label: "Destek" },
];

export async function SiteHeader() {
  const [user, liveRows] = await Promise.all([
    getCurrentUser().catch(() => null),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(liveStreamers)
      .where(sql`${liveStreamers.isLive} = true`)
      .catch(() => [{ count: 0 }]),
  ]);
  const liveCount = liveRows[0]?.count ?? 0;

  return (
    <header className="sticky top-0 z-40 border-b border-white/8 bg-[#08070d]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-8">
          <Link href="/" className="shrink-0">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-1 lg:flex">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-lg px-2.5 py-2 text-[0.84rem] font-medium text-white/70 transition hover:bg-white/5 hover:text-white"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[0.72rem] font-medium text-white/60 md:flex">
            <span className="live-dot" />
            {liveCount > 0 ? `${liveCount} yayıncı canlı` : "Yayınlar hazır"}
          </span>
          <Link
            href="/fiyatlar"
            className="hidden rounded-full border border-[#ff5a82]/45 px-4 py-1.5 text-[0.8rem] font-semibold text-[#ff88a6] transition hover:bg-[#ff2d5e]/12 sm:inline-flex"
          >
            Satın al
          </Link>
          <span className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[0.75rem] font-semibold text-white/70 md:flex">
            TR
            <svg viewBox="0 0 20 20" className="h-3 w-3 fill-current opacity-50">
              <path d="M5.5 7.5 10 12l4.5-4.5" stroke="currentColor" strokeWidth="1.8" fill="none" />
            </svg>
          </span>
          <Link
            href={user ? "/hesap" : "/giris"}
            className="btn btn-primary hidden !px-5 !py-2 sm:inline-flex"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="8" r="3.6" />
              <path d="M4.5 20c1.2-3.6 4-5.4 7.5-5.4s6.3 1.8 7.5 5.4" />
            </svg>
            {user ? user.name.split(" ")[0] : "Hesabım"}
          </Link>
          <HeaderMobile loggedIn={Boolean(user)} />
        </div>
      </div>
    </header>
  );
}
