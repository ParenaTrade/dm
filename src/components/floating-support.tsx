import Link from "next/link";

export function FloatingSupport() {
  return (
    <>
      <Link
        href="/destek"
        className="fixed bottom-4 left-4 z-30 hidden items-center gap-3 rounded-2xl border border-white/12 bg-[#12101b]/95 px-3.5 py-2.5 text-left shadow-[0_18px_44px_-20px_rgba(0,0,0,0.9)] backdrop-blur transition hover:border-[#ff5a82]/40 sm:flex"
      >
        <span className="grid h-9 w-9 place-items-center rounded-full bg-[#25d366] text-lg">📣</span>
        <span className="leading-tight">
          <span className="block text-[0.7rem] font-semibold text-white/90">Duyuru kanalı</span>
          <span className="block text-[0.68rem] text-white/45">WhatsApp</span>
        </span>
      </Link>
      <Link
        href="/destek"
        className="fixed bottom-4 right-4 z-30 flex items-center gap-2.5 rounded-full border border-white/12 bg-[#12101b]/95 py-2 pl-2 pr-4 shadow-[0_18px_44px_-20px_rgba(0,0,0,0.9)] backdrop-blur transition hover:border-[#ff5a82]/40"
      >
        <span className="relative grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-[#ff2d5e] to-[#ff7a56] text-white">
          <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.4 8.7 8.7 0 0 1-3.8-.9L3 21l1.9-5.2A8.4 8.4 0 0 1 12.5 3 8.4 8.4 0 0 1 21 11.5Z" />
          </svg>
          <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#12101b]" />
        </span>
        <span className="leading-tight">
          <span className="block text-[0.78rem] font-semibold text-white">Canlı destek</span>
          <span className="block text-[0.62rem] text-white/45">Yaklaşık 2 dakikada yanıt</span>
        </span>
      </Link>
    </>
  );
}
