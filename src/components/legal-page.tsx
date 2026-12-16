import type { ReactNode } from "react";

/** Yasal sayfa iskeleti. İçerik hukuki incelemeden geçirilmeden yayınlanmamalıdır. */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="starfield min-h-[70vh] py-12">
      <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
        <p className="mb-5 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-[0.78rem] leading-relaxed text-amber-100">
          <strong>Taslak metin.</strong> Bu sayfa iskelet olarak hazırlanmıştır ve hukuki incelemeden geçirilmelidir. Yayına almadan önce
          şirket unvanı, adres, vergi bilgileri ve geçerli mevzuata uygun içerikle bir hukuk danışmanı tarafından tamamlanmalıdır.
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight text-white">{title}</h1>
        <div className="mt-5 space-y-4 text-[0.88rem] leading-relaxed text-white/60">{children}</div>
      </div>
    </main>
  );
}

export function Clause({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-base font-bold text-white/85">{title}</h2>
      <p className="mt-1">{children}</p>
    </section>
  );
}
