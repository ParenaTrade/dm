import Link from "next/link";
import { Logo } from "@/components/brand";

const COLUMNS = [
  {
    title: "Platform",
    links: [
      { href: "/oyunlar", label: "Oyun kataloğu" },
      { href: "/fiyatlar", label: "Fiyatlar" },
      { href: "/hesap/widget", label: "Maxi Widget" },
      { href: "/hesap/kurulum", label: "Kurulum rehberi" },
    ],
  },
  {
    title: "Destek",
    links: [
      { href: "/destek", label: "Canlı destek" },
      { href: "/#sss", label: "Sık sorulan sorular" },
      { href: "/hesap/abonelik", label: "Abonelik yönetimi" },
      { href: "/giris", label: "Hesap girişi" },
    ],
  },
  {
    title: "Kurumsal",
    links: [
      { href: "/fiyatlar#ajans", label: "Ajans paketi" },
      { href: "/#istatistik", label: "Yayıncı istatistikleri" },
      { href: "/destek", label: "İletişim" },
      { href: "/admin", label: "Yönetim paneli" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="relative mt-20 border-t border-white/8 bg-[#08070d]">
      <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-white/45">
            TikTok canlı yayınını izleyicilerinle birlikte oynanan Türkçe oyunlara çevir. İndirme yok,
            TikTokFinity yok, ek program yok: satın al, tek bir linki yayına ekle, oyun başlasın.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <span className="chip">🇹🇷 Türkçe sesli sunucu</span>
            <span className="chip">⚡ 2 dakikada kurulum</span>
          </div>
        </div>
        {COLUMNS.map((column) => (
          <div key={column.title}>
            <p className="text-[0.7rem] font-bold uppercase tracking-[0.2em] text-white/35">{column.title}</p>
            <ul className="mt-4 space-y-2.5">
              {column.links.map((link) => (
                <li key={link.label}>
                  <Link href={link.href} className="text-sm text-white/60 transition hover:text-white">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-white/8">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 py-5 text-xs text-white/35 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>© {new Date().getFullYear()} TikBox — TikTok canlı yayın oyun platformu. Bağımsız üçüncü taraf yazılımıdır.</p>
          <p>TikTok, TikTok Ltd.&apos;nin tescilli markasıdır. Bu platform TikTok ile resmi olarak bağlantılı değildir.</p>
        </div>
      </div>
    </footer>
  );
}
