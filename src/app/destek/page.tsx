import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { SupportForm } from "@/components/support-form";
import { SectionHeading } from "@/components/brand";

export const dynamic = "force-dynamic";

export const metadata = { title: "Destek — TikBox" };

const CHANNELS = [
  { icon: "💬", title: "WhatsApp canlı destek", text: "Hafta içi 10:00 – 24:00, ortalama 2 dakikada yanıt.", cta: "WhatsApp'tan yaz", href: "https://wa.me/905000000000" },
  { icon: "✉️", title: "E-posta", text: "destek@tikbox.tr · 24 saat içinde dönüş.", cta: "E-posta gönder", href: "mailto:destek@tikbox.tr" },
  { icon: "📚", title: "Kurulum rehberi", text: "Android, iPhone ve bilgisayar için adım adım anlatım.", cta: "Rehbere git", href: "/hesap/kurulum" },
];

const MINI_FAQ = [
  { q: "Lisansım hemen tanımlanır mı?", a: "Evet. Ödeme onaylandığı anda lisans hesabına tanımlanır; Oyunlarım sayfasında görünür." },
  { q: "İade koşulları nedir?", a: "Kurulum kaynaklı çözülemeyen sorunlarda ilk 30 gün içinde ücret iadesi yapılır." },
  { q: "Ajansım için toplu lisans alabilir miyim?", a: "Evet, ajans paketi ile sınırsız yayıncıyı tek panelden yönetebilirsin. Destek üzerinden teklif al." },
];

export default async function SupportPage() {
  const user = await getCurrentUser().catch(() => null);

  return (
    <main className="starfield min-h-screen">
      <section className="border-b border-white/6">
        <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
          <SectionHeading
            center={false}
            eyebrow="Destek"
            title={<>Yayın hazır, <span className="gradient-text">biz buradayız</span></>}
            description="Kurulumdan ödemeye kadar her konuda yardım. WhatsApp en hızlı kanal."
          />
        </div>
      </section>

      <section className="mx-auto grid w-full max-w-6xl gap-5 px-4 py-10 sm:px-6 lg:grid-cols-[1.1fr_0.9fr]">
        <SupportForm defaultEmail={user?.email ?? ""} defaultName={user?.name ?? ""} />

        <div className="space-y-3">
          {CHANNELS.map((channel) => (
            <a
              key={channel.title}
              href={channel.href}
              className="card card-hover flex items-start gap-3 p-4"
              target={channel.href.startsWith("http") ? "_blank" : undefined}
              rel={channel.href.startsWith("http") ? "noreferrer" : undefined}
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/8 text-lg">{channel.icon}</span>
              <span className="min-w-0">
                <span className="block text-[0.85rem] font-bold text-white">{channel.title}</span>
                <span className="mt-0.5 block text-[0.75rem] text-white/45">{channel.text}</span>
                <span className="mt-1.5 block text-[0.75rem] font-semibold text-[#ff8aa5]">{channel.cta} →</span>
              </span>
            </a>
          ))}

          <div className="card p-4">
            <h2 className="text-sm font-bold text-white">Hızlı yanıtlar</h2>
            <div className="mt-2.5 space-y-2">
              {MINI_FAQ.map((item) => (
                <details key={item.q} className="rounded-xl border border-white/8 bg-black/20 px-3 py-2">
                  <summary className="cursor-pointer text-[0.78rem] font-semibold text-white/80">{item.q}</summary>
                  <p className="mt-1.5 text-[0.74rem] leading-relaxed text-white/45">{item.a}</p>
                </details>
              ))}
            </div>
            <Link href="/#sss" className="mt-3 inline-block text-[0.75rem] font-semibold text-[#ff8aa5] hover:text-white">
              Tüm sorular →
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-4 pb-14 sm:px-6">
        <div className="card flex flex-col items-start justify-between gap-3 border-[#ff5a82]/25 p-5 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-bold text-white">Kurulumu biz yapalım</h2>
            <p className="mt-1 text-[0.8rem] text-white/45">
              WhatsApp&apos;tan yayın ekranını paylaş, ekibimiz oyunu ve widget&apos;ı senin için bağlasın.
            </p>
          </div>
          <Link href="/fiyatlar" className="btn btn-primary shrink-0">Planları gör</Link>
        </div>
      </section>
    </main>
  );
}
