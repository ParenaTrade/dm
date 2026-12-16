"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { formatPrice } from "@/lib/format";

export type OrderViewProps = {
  order: { orderNo: string; status: string; provider: string; amountCents: number; currency: string; expiresAt: string; planName: string; noticeSubmitted: boolean };
  banks: { id: string; bankName: string; accountHolder: string; iban: string }[];
  wallets: { id: string; network: string; asset: string; address: string; qr: string }[];
  receiptsEnabled: boolean;
};

const WAITING = ["pending", "awaiting_payment", "awaiting_review"];

function Copy({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-ghost shrink-0 !px-2.5 !py-1 !text-[0.68rem]"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* yoksay */
        }
      }}
    >
      {done ? "✓" : "Kopyala"}
    </button>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-black/25 px-3 py-2 text-[0.78rem]">
      <span className="text-white/40">{label}</span>
      <span className="flex min-w-0 items-center gap-2">
        <code className="truncate text-white/85">{value}</code>
        <Copy value={value} />
      </span>
    </div>
  );
}

export function OrderView({ order, banks, wallets, receiptsEnabled }: OrderViewProps) {
  const router = useRouter();
  const [status, setStatus] = useState(order.status);
  const [noticeSent, setNoticeSent] = useState(order.noticeSubmitted);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const poll = useCallback(async () => {
    const res = await fetch(`/api/orders/${order.orderNo}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as { order?: { status: string } };
    if (data.order) setStatus(data.order.status);
  }, [order.orderNo]);

  useEffect(() => {
    if (!WAITING.includes(status)) return;
    const id = setInterval(() => void poll(), 5000);
    return () => clearInterval(id);
  }, [status, poll]);

  async function cancel() {
    setBusy(true);
    const res = await fetch(`/api/orders/${order.orderNo}/cancel`, { method: "POST" });
    setBusy(false);
    if (res.ok) setStatus("canceled");
    else setError("Sipariş iptal edilemedi.");
  }

  async function notify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    const res = await fetch(`/api/orders/${order.orderNo}/notify`, { method: "POST", body: new FormData(event.currentTarget) });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    setBusy(false);
    if (!res.ok || !data.ok) return setError(data.error ?? "Bildirim gönderilemedi");
    setNoticeSent(true);
    setStatus("awaiting_review");
  }

  const amount = formatPrice(order.amountCents, order.currency);

  if (status === "paid") {
    return (
      <div className="card border-emerald-400/30 p-6 text-center">
        <p className="text-3xl">✅</p>
        <h2 className="mt-2 text-xl font-extrabold text-white">Ödemen onaylandı</h2>
        <p className="mt-1 text-sm text-white/55">{order.planName} lisansın hesabına tanımlandı.</p>
        <div className="mt-4 flex justify-center gap-2">
          <Link href="/hesap/oyunlarim" className="btn btn-primary">Oyunlarıma git</Link>
          <button type="button" className="btn btn-ghost" onClick={() => router.refresh()}>Yenile</button>
        </div>
      </div>
    );
  }

  if (["failed", "expired", "canceled", "refunded"].includes(status)) {
    const text: Record<string, string> = {
      failed: "Ödeme tamamlanamadı ya da onaylanmadı.",
      expired: "Siparişin süresi doldu.",
      canceled: "Sipariş iptal edildi.",
      refunded: "Bu siparişin ödemesi iade edildi.",
    };
    return (
      <div className="card p-6 text-center">
        <p className="text-3xl">⚠️</p>
        <h2 className="mt-2 text-lg font-extrabold text-white">{text[status]}</h2>
        <p className="mt-1 text-sm text-white/45">Yeni bir sipariş oluşturabilir ya da destekle iletişime geçebilirsin.</p>
        <div className="mt-4 flex justify-center gap-2">
          <Link href="/fiyatlar" className="btn btn-primary">Planlara dön</Link>
          <Link href="/destek" className="btn btn-ghost">Destek</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[0.65rem] font-bold uppercase tracking-[0.16em] text-white/35">Sipariş</p>
            <p className="font-mono text-lg font-bold text-white">{order.orderNo}</p>
          </div>
          <p className="text-right text-xl font-extrabold text-white">{amount}</p>
        </div>
        <p className="mt-1 text-[0.75rem] text-white/40">Son ödeme zamanı: {new Date(order.expiresAt).toLocaleString("tr-TR")}</p>
      </div>

      {status === "awaiting_review" && (
        <div className="card border-amber-400/30 p-5 text-[0.82rem] text-amber-100">
          Ödeme bildirimin alındı. Yönetici incelemesinden sonra lisansın açılır ve e-posta ile haber veririz. Bu sayfa otomatik yenilenir.
        </div>
      )}

      {order.provider === "bank" && status !== "awaiting_review" && (
        <div className="card space-y-3 p-5">
          <h2 className="text-sm font-bold text-white">Havale / EFT bilgileri</h2>
          <p className="text-[0.78rem] text-white/50">
            Tutarı aşağıdaki hesaplardan birine gönder. <strong className="text-white/80">Açıklama kısmına mutlaka sipariş kodunu yaz:</strong>
          </p>
          <Row label="Açıklama kodu" value={order.orderNo} />
          <Row label="Tutar" value={amount} />
          {banks.map((b) => (
            <div key={b.id} className="space-y-1.5 rounded-xl border border-white/10 p-3">
              <p className="text-[0.8rem] font-semibold text-white/85">{b.bankName}</p>
              <Row label="Hesap sahibi" value={b.accountHolder} />
              <Row label="IBAN" value={b.iban} />
            </div>
          ))}
        </div>
      )}

      {order.provider === "crypto" && status !== "awaiting_review" && (
        <div className="card space-y-3 p-5">
          <h2 className="text-sm font-bold text-white">Kripto ödeme bilgileri</h2>
          <p className="rounded-lg bg-rose-400/10 px-3 py-2 text-[0.76rem] text-rose-200">
            Yalnızca belirtilen ağı ve varlığı kullan. Yanlış ağa gönderilen ödeme kaybolur ve geri alınamaz.
          </p>
          <Row label="Tutar" value={amount} />
          {wallets.map((w) => (
            <div key={w.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={w.qr} alt={`${w.network} cüzdan QR`} width={110} height={110} className="rounded-lg bg-white p-1" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-[0.8rem] font-semibold text-white/85">{w.asset} · {w.network}</p>
                <Row label="Adres" value={w.address} />
              </div>
            </div>
          ))}
        </div>
      )}

      {(order.provider === "bank" || order.provider === "crypto") && status === "awaiting_payment" && (
        <form onSubmit={notify} className="card space-y-3 p-5">
          <h2 className="text-sm font-bold text-white">Ödemeyi yaptım</h2>
          {order.provider === "bank" ? (
            <>
              <div><label className="label" htmlFor="n-sender">Gönderen ad soyad</label><input id="n-sender" name="senderName" className="input" required /></div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div><label className="label" htmlFor="n-amount">Gönderilen tutar</label><input id="n-amount" name="amount" type="number" step="0.01" min="0" className="input" required /></div>
                <div><label className="label" htmlFor="n-date">Tarih / saat</label><input id="n-date" name="paidAt" type="datetime-local" className="input" required /></div>
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="label" htmlFor="n-net">Ağ</label>
                <select id="n-net" name="network" className="input">
                  {Array.from(new Set(wallets.map((w) => w.network))).map((n) => <option key={n}>{n}</option>)}
                </select>
              </div>
              <div><label className="label" htmlFor="n-tx">İşlem hash&apos;i (TXID)</label><input id="n-tx" name="txid" className="input font-mono" required minLength={20} /></div>
            </>
          )}
          {receiptsEnabled && (
            <div>
              <label className="label" htmlFor="n-file">Dekont / ekran görüntüsü (isteğe bağlı, png/jpg/pdf, en fazla 5 MB)</label>
              <input id="n-file" name="receipt" type="file" accept="image/png,image/jpeg,application/pdf" className="input" />
            </div>
          )}
          {error && <p className="rounded-xl border border-rose-400/30 bg-rose-400/10 px-3 py-2 text-[0.78rem] text-rose-200">{error}</p>}
          <button type="submit" disabled={busy} className="btn btn-primary w-full">{busy ? "Gönderiliyor…" : "Ödemeyi yaptım, bildir"}</button>
        </form>
      )}

      {(order.provider === "paytr") && (
        <div className="card p-5 text-center">
          <p className="text-[0.82rem] text-white/55">Kart ödemesini tamamlamadıysan güvenli ödeme sayfasına dönebilirsin.</p>
          <Link href={`/odeme/paytr/${order.orderNo}`} className="btn btn-primary mt-3">Ödeme sayfasına dön</Link>
        </div>
      )}
      {order.provider === "stripe" && (
        <div className="card p-5 text-center text-[0.82rem] text-white/55">
          Stripe ödemen doğrulanıyor. Ödemeyi tamamladıysan bu sayfa otomatik güncellenir. Tamamlamadıysan siparişi iptal edip yeniden başlatabilirsin.
        </div>
      )}

      {noticeSent && status !== "awaiting_review" && <p className="text-center text-[0.78rem] text-emerald-300">Bildirimin alındı.</p>}
      {error && status !== "awaiting_payment" && <p className="text-center text-[0.78rem] text-rose-300">{error}</p>}
      {status !== "awaiting_review" && (
        <p className="text-center">
          <button type="button" onClick={() => void cancel()} disabled={busy} className="text-[0.75rem] text-white/35 hover:text-rose-300">Siparişi iptal et</button>
        </p>
      )}
    </div>
  );
}
