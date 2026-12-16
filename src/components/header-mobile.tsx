"use client";

import Link from "next/link";
import { useState } from "react";

const NAV = [
  { href: "/oyunlar", label: "Oyunlar" },
  { href: "/#kurulum", label: "Kurulum" },
  { href: "/#nasil-calisir", label: "Rehber" },
  { href: "/#sss", label: "Sık sorulanlar" },
  { href: "/destek", label: "Destek" },
];

export function HeaderMobile({ loggedIn }: { loggedIn: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label="Menüyü aç"
        className="grid h-10 w-10 place-items-center rounded-xl border border-white/12 bg-white/5 text-white/80"
      >
        <span className="space-y-1.5">
          <span className="block h-0.5 w-5 bg-current" />
          <span className="block h-0.5 w-5 bg-current" />
          <span className="block h-0.5 w-3.5 bg-current" />
        </span>
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full z-50 border-b border-white/10 bg-[#0b0912]/98 px-4 pb-5 pt-3 backdrop-blur-xl">
          <nav className="grid gap-1">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm text-white/75 hover:bg-white/5 hover:text-white"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="mt-4 grid gap-2">
            <Link href="/fiyatlar" onClick={() => setOpen(false)} className="btn btn-outline-brand">
              Satın al
            </Link>
            <Link href={loggedIn ? "/hesap" : "/giris"} onClick={() => setOpen(false)} className="btn btn-primary">
              {loggedIn ? "Hesabım" : "Giriş yap / Kayıt ol"}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
