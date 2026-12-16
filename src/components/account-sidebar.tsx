"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { formatDate } from "@/lib/format";

const ITEMS = [
  { href: "/hesap", label: "Oyunlarım", icon: "🎮" },
  { href: "/hesap/widget", label: "Maxi Widget", icon: "🔔" },
  { href: "/hesap/kurulum", label: "Yayına ekleme", icon: "📅" },
  { href: "/hesap/abonelik", label: "Aboneliklerim", icon: "⭐" },
  { href: "/hesap/davet", label: "Davet et", icon: "🎁", badge: "+7 gün" },
  { href: "/hesap/ayarlar", label: "Hesap ayarları", icon: "⚙️" },
];

export function AccountSidebar({
  name,
  email,
  planName,
  endsAt,
}: {
  name: string;
  email: string;
  planName: string;
  endsAt: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  async function logout() {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  return (
    <aside className="w-full shrink-0 lg:w-64">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="mb-2 flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm font-semibold text-white lg:hidden"
      >
        Hesap menüsü
        <span className="text-white/40">{open ? "▲" : "▼"}</span>
      </button>
      <div className={`${open ? "block" : "hidden"} rounded-2xl border border-white/8 bg-[#0c0a13] p-3 lg:block`}>
        <div className="mb-3 rounded-xl border border-white/8 bg-white/[0.03] p-3">
          <p className="truncate text-sm font-bold text-white">{name}</p>
          <p className="truncate text-[0.7rem] text-white/40">{email}</p>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="chip !border-[#ff5a82]/30 !bg-[#ff2d5e]/10 !text-[#ffa9be]">{planName}</span>
            <span className="text-[0.62rem] text-white/35">{endsAt ? formatDate(endsAt) : "ücretsiz"}</span>
          </div>
        </div>
        <nav className="space-y-0.5">
          {ITEMS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[0.83rem] font-medium transition ${
                  active
                    ? "border border-[#ff5a82]/35 bg-[#ff2d5e]/12 text-white"
                    : "border border-transparent text-white/55 hover:bg-white/5 hover:text-white"
                }`}
              >
                <span className="w-4 text-center text-[0.85rem]">{item.icon}</span>
                <span className="flex-1">{item.label}</span>
                {item.badge && (
                  <span className="rounded-full bg-gradient-to-r from-[#ff2d5e] to-[#ff7a56] px-1.5 py-0.5 text-[0.58rem] font-bold text-white">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
        <div className="my-3 h-px bg-white/8" />
        <nav className="space-y-0.5">
          <Link href="/oyunlar" className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[0.83rem] text-white/55 hover:bg-white/5 hover:text-white">
            <span className="w-4 text-center">🛍️</span> Mağaza
          </Link>
          <Link href="/destek" className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[0.83rem] text-white/55 hover:bg-white/5 hover:text-white">
            <span className="w-4 text-center">💬</span> Canlı destek
          </Link>
          <button
            type="button"
            onClick={() => void logout()}
            disabled={busy}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[0.83rem] text-white/40 hover:bg-white/5 hover:text-white"
          >
            <span className="w-4 text-center">↩︎</span> {busy ? "Çıkılıyor…" : "Çıkış yap"}
          </button>
        </nav>
      </div>
    </aside>
  );
}
