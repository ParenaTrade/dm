import Link from "next/link";
import { Icon } from "@/components/icons";

/** Müşteri açısından DampingVar'ın çalışma şekli: beş sade adım. */
const STEPS: { title: string; desc: string }[] = [
  { title: "DampingVar'a gir.", desc: "Üyelik zorunlu değil; işletmeleri ve kampanyaları hemen keşfetmeye başla." },
  { title: "Konumuna en yakın işletmeleri keşfet.", desc: "Konumunu kullan ya da il, ilçe, semt ve mahalle seçerek yakınındaki işletmeleri gör." },
  { title: "İşletmenin dijital vitrini ve kampanyalarını incele.", desc: "İşletme bilgilerini, çalışma saatlerini, galerisini, yorumlarını ve aktif kampanyalarını tek sayfada bul." },
  { title: "İşletmenin kendi web sitesini ziyaret et.", desc: "İşletmenin resmi web sitesine veya DampingVar dijital vitrin sitesine git." },
  { title: "Siparişini veya alışverişini işletmenin kendi sistemi üzerinden gerçekleştir.", desc: "Sipariş, sepet ve ödeme işletmenin kendi web sitesinde tamamlanır; DampingVar ödeme almaz." },
];

export default function HowItWorks() {
  return (
    <div>
      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {STEPS.map((s, i) => (
          <li key={s.title} className="card flex h-full flex-col p-5">
            <span className="tabular flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink text-[0.86rem] font-bold text-white">
              {i + 1}
            </span>
            <p className="mt-4 font-display text-[1rem] font-bold leading-snug text-ink">{s.title}</p>
            <p className="mt-1.5 text-[0.84rem] leading-relaxed text-muted">{s.desc}</p>
          </li>
        ))}
      </ol>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Link
          href="/isletmeler"
          className="inline-flex h-10 items-center gap-2 rounded-[3px] bg-accent px-4 text-[0.86rem] font-semibold text-white transition-colors hover:bg-accent-600"
        >
          <Icon.store size={15} /> İşletmeleri keşfet
        </Link>
        <Link
          href="/kampanyalar"
          className="inline-flex h-10 items-center gap-2 rounded-[3px] border-2 border-ink/25 bg-surface px-4 text-[0.86rem] font-semibold text-ink transition-colors hover:border-ink"
        >
          <Icon.tag size={15} /> Kampanyaları gör
        </Link>
        <Link href="/islem-akisi" className="link-sweep inline-flex items-center gap-1.5 text-[0.86rem] font-semibold text-accent">
          İşlem akışını incele <Icon.arrowRight size={14} />
        </Link>
      </div>
    </div>
  );
}
