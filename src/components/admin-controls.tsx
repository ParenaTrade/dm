"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function AdminGameManager({
  initialGames,
}: {
  initialGames: {
    id: string;
    title: string;
    slug: string;
    category: string;
    isFree: boolean;
    isPublished: boolean;
    featured: boolean;
  }[];
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    title: "",
    subtitle: "",
    description: "",
    category: "Arcade",
    coverUrl: "",
    isFree: false,
    featured: false,
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const response = await fetch("/api/admin/games", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = (await response.json()) as { ok?: boolean; error?: string; game?: { slug: string } };
    setBusy(false);
    if (!response.ok || !data.ok) {
      setMessage(data.error ?? "Oyun eklenemedi");
      return;
    }
    setMessage(`"${form.title}" yayınlandı (${data.game?.slug}).`);
    setForm({ title: "", subtitle: "", description: "", category: "Arcade", coverUrl: "", isFree: false, featured: false });
    router.refresh();
  }

  async function patch(id: string, payload: Record<string, boolean>) {
    setBusy(true);
    await fetch("/api/admin/games", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...payload }),
    });
    setBusy(false);
    router.refresh();
  }

  async function remove(id: string) {
    if (!window.confirm("Bu oyunu katalogdan silmek istediğine emin misin?")) return;
    setBusy(true);
    await fetch("/api/admin/games", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px] lg:items-start">
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/8 px-4 py-3">
          <h2 className="text-sm font-bold text-white">Oyun kataloğu</h2>
          <span className="text-[0.68rem] text-white/35">{initialGames.length} oyun</span>
        </div>
        <div className="max-h-[520px] divide-y divide-white/5 overflow-y-auto">
          {initialGames.map((game) => (
            <div key={game.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-[0.78rem]">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-white/85">{game.title}</p>
                <p className="truncate text-[0.66rem] text-white/35">/{game.slug} · {game.category}</p>
              </div>
              <span className={`chip !text-[0.58rem] ${game.isFree ? "!border-emerald-400/25 !text-emerald-300" : ""}`}>
                {game.isFree ? "ücretsiz" : "premium"}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void patch(game.id, { isPublished: !game.isPublished })}
                className={`rounded-full border px-2 py-1 text-[0.62rem] font-semibold ${
                  game.isPublished
                    ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                    : "border-white/15 bg-white/5 text-white/45"
                }`}
              >
                {game.isPublished ? "Yayında" : "Gizli"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void patch(game.id, { featured: !game.featured })}
                className={`rounded-full border px-2 py-1 text-[0.62rem] font-semibold ${
                  game.featured ? "border-[#ff5a82]/40 bg-[#ff2d5e]/12 text-[#ffa9be]" : "border-white/15 bg-white/5 text-white/40"
                }`}
              >
                {game.featured ? "Öne çıkan" : "Öne çıkar"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void remove(game.id)}
                className="text-[0.65rem] text-white/25 hover:text-rose-300"
              >
                sil
              </button>
            </div>
          ))}
        </div>
      </div>

      <form onSubmit={create} className="card p-4">
        <h2 className="text-sm font-bold text-white">Yeni oyun yayınla</h2>
        <div className="mt-3 space-y-2.5">
          <div>
            <label className="label" htmlFor="g-title">Oyun adı</label>
            <input id="g-title" className="input" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
          </div>
          <div>
            <label className="label" htmlFor="g-sub">Alt başlık</label>
            <input id="g-sub" className="input" value={form.subtitle} onChange={(event) => setForm({ ...form, subtitle: event.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="g-desc">Açıklama</label>
            <textarea id="g-desc" rows={3} className="input resize-none" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} required />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label" htmlFor="g-cat">Kategori</label>
              <input id="g-cat" className="input" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="g-cover">Kapak yolu</label>
              <input id="g-cover" className="input" value={form.coverUrl} onChange={(event) => setForm({ ...form, coverUrl: event.target.value })} placeholder="/games/..." />
            </div>
          </div>
          <div className="flex gap-3 text-[0.75rem] text-white/55">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={form.isFree} onChange={(event) => setForm({ ...form, isFree: event.target.checked })} className="h-3.5 w-3.5 accent-[#ff2d5e]" />
              Ücretsiz
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={form.featured} onChange={(event) => setForm({ ...form, featured: event.target.checked })} className="h-3.5 w-3.5 accent-[#ff2d5e]" />
              Öne çıkan
            </label>
          </div>
        </div>
        {message && <p className="mt-2 text-[0.72rem] text-white/50">{message}</p>}
        <button type="submit" disabled={busy} className="btn btn-primary mt-3 w-full !py-2 !text-xs">
          {busy ? "Yayınlanıyor…" : "Oyunu yayınla"}
        </button>
        <p className="mt-2 text-[0.66rem] leading-relaxed text-white/25">
          Eklenen oyunlar anında katalogda görünür. Kapak boş bırakılırsa marka rengiyle otomatik kapak üretilir.
        </p>
      </form>
    </div>
  );
}

/** Havale/kripto siparişleri: onayla / reddet. Onay, gelen tutarı ister; uyuşmazlıkta açık uyarı gösterir. */
export function AdminOrderActions({ orderId, expectedCents, hasReceipt }: { orderId: string; expectedCents: number; hasReceipt: boolean }) {
  const router = useRouter();
  const [received, setReceived] = useState(String(expectedCents / 100));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "warn" | "ok"; text: string } | null>(null);
  const [needConfirm, setNeedConfirm] = useState(false);

  async function act(action: "approve" | "reject", confirmMismatch = false) {
    setBusy(true);
    setMessage(null);
    const receivedCents = Math.round(Number(received.replace(",", ".")) * 100);
    const res = await fetch("/api/admin/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId, action, receivedCents, note, confirmMismatch }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; needConfirm?: boolean; alreadyDone?: boolean };
    setBusy(false);
    if (res.ok && data.ok) {
      setMessage({ tone: "ok", text: data.alreadyDone ? "Bu sipariş zaten onaylanmış." : action === "approve" ? "Onaylandı." : "Reddedildi." });
      router.refresh();
      return;
    }
    if (data.needConfirm) setNeedConfirm(true);
    setMessage({ tone: data.needConfirm ? "warn" : "error", text: data.error ?? "İşlem başarısız" });
  }

  return (
    <div className="mt-2 space-y-2 rounded-xl border border-white/10 bg-black/25 p-3">
      <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
        <div>
          <label className="label">Gelen tutar</label>
          <input className="input" value={received} onChange={(e) => { setReceived(e.target.value); setNeedConfirm(false); }} inputMode="decimal" />
        </div>
        <div>
          <label className="label">Not (isteğe bağlı)</label>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button disabled={busy} onClick={() => void act("approve", needConfirm)} className="btn btn-primary !py-1.5 !text-xs">
          {needConfirm ? "Uyuşmazlığa rağmen onayla" : "Onayla"}
        </button>
        <button disabled={busy} onClick={() => void act("reject")} className="btn btn-ghost !py-1.5 !text-xs text-rose-300">Reddet</button>
        {hasReceipt && (
          <a href={`/api/admin/receipt?orderId=${orderId}`} target="_blank" rel="noreferrer" className="btn btn-ghost !py-1.5 !text-xs">Dekontu gör</a>
        )}
      </div>
      {message && (
        <p className={`text-[0.74rem] ${message.tone === "ok" ? "text-emerald-300" : message.tone === "warn" ? "text-amber-300" : "text-rose-300"}`}>{message.text}</p>
      )}
    </div>
  );
}

type BankRow = { id: string; bankName: string; accountHolder: string; iban: string; currency: string; active: boolean };
type WalletRow = { id: string; network: string; asset: string; address: string; active: boolean };

/** Banka hesapları ve kripto cüzdanları (koda gömülü değil, buradan yönetilir). */
export function AdminPaymentSettings({ banks, wallets }: { banks: BankRow[]; wallets: WalletRow[] }) {
  const router = useRouter();
  const [bank, setBank] = useState({ bankName: "", accountHolder: "", iban: "", currency: "TRY" });
  const [wallet, setWallet] = useState({ network: "TRC20", asset: "USDT", address: "" });
  const [error, setError] = useState<string | null>(null);

  async function call(method: string, body: object) {
    setError(null);
    const res = await fetch("/api/admin/payment-settings", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) return setError(data.error ?? "İşlem başarısız");
    router.refresh();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card p-4">
        <h3 className="text-sm font-bold text-white">Banka hesapları (Havale/EFT)</h3>
        <div className="mt-3 space-y-2">
          {banks.length === 0 && <p className="text-[0.78rem] text-white/35">Henüz hesap yok. Hesap eklenmeden havale yöntemi görünmez.</p>}
          {banks.map((b) => (
            <div key={b.id} className="rounded-xl border border-white/8 p-2.5 text-[0.76rem]">
              <p className="font-semibold text-white/85">{b.bankName} · {b.currency}</p>
              <p className="text-white/50">{b.accountHolder}</p>
              <p className="font-mono text-white/60">{b.iban}</p>
              <div className="mt-1.5 flex gap-2">
                <button className="btn btn-ghost !px-2.5 !py-1 !text-[0.68rem]" onClick={() => void call("PATCH", { kind: "bank", id: b.id, active: !b.active })}>{b.active ? "Pasifleştir" : "Aktifleştir"}</button>
                <button className="btn btn-ghost !px-2.5 !py-1 !text-[0.68rem] text-rose-300" onClick={() => confirm("Hesap silinsin mi?") && void call("DELETE", { kind: "bank", id: b.id })}>Sil</button>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 grid gap-2">
          <input className="input" placeholder="Banka adı" value={bank.bankName} onChange={(e) => setBank({ ...bank, bankName: e.target.value })} />
          <input className="input" placeholder="Hesap sahibi" value={bank.accountHolder} onChange={(e) => setBank({ ...bank, accountHolder: e.target.value })} />
          <input className="input font-mono" placeholder="IBAN (TR…)" value={bank.iban} onChange={(e) => setBank({ ...bank, iban: e.target.value })} />
          <button className="btn btn-primary !py-2" onClick={() => void call("POST", { kind: "bank", ...bank })}>Hesap ekle</button>
        </div>
      </div>

      <div className="card p-4">
        <h3 className="text-sm font-bold text-white">Kripto cüzdanları</h3>
        <div className="mt-3 space-y-2">
          {wallets.length === 0 && <p className="text-[0.78rem] text-white/35">Henüz cüzdan yok. Cüzdan eklenmeden kripto yöntemi görünmez.</p>}
          {wallets.map((w) => (
            <div key={w.id} className="rounded-xl border border-white/8 p-2.5 text-[0.76rem]">
              <p className="font-semibold text-white/85">{w.asset} · {w.network}</p>
              <p className="break-all font-mono text-white/60">{w.address}</p>
              <div className="mt-1.5 flex gap-2">
                <button className="btn btn-ghost !px-2.5 !py-1 !text-[0.68rem]" onClick={() => void call("PATCH", { kind: "crypto", id: w.id, active: !w.active })}>{w.active ? "Pasifleştir" : "Aktifleştir"}</button>
                <button className="btn btn-ghost !px-2.5 !py-1 !text-[0.68rem] text-rose-300" onClick={() => confirm("Cüzdan silinsin mi?") && void call("DELETE", { kind: "crypto", id: w.id })}>Sil</button>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 grid gap-2">
          <div className="grid grid-cols-2 gap-2">
            <input className="input" placeholder="Ağ (TRC20)" value={wallet.network} onChange={(e) => setWallet({ ...wallet, network: e.target.value })} />
            <input className="input" placeholder="Varlık (USDT)" value={wallet.asset} onChange={(e) => setWallet({ ...wallet, asset: e.target.value })} />
          </div>
          <input className="input font-mono" placeholder="Cüzdan adresi" value={wallet.address} onChange={(e) => setWallet({ ...wallet, address: e.target.value })} />
          <button className="btn btn-primary !py-2" onClick={() => void call("POST", { kind: "crypto", ...wallet })}>Cüzdan ekle</button>
        </div>
      </div>
      {error && <p className="text-[0.78rem] text-rose-300 lg:col-span-2">{error}</p>}
    </div>
  );
}

type CouponRow = { code: string; percentOff: number; active: boolean; redeemedCount: number; maxRedemptions: number | null; expiresAt: string | null; perUserLimit: number };

export function AdminCoupons({ coupons }: { coupons: CouponRow[] }) {
  const router = useRouter();
  const [form, setForm] = useState({ code: "", percentOff: "20", maxRedemptions: "", expiresAt: "", perUserLimit: "1" });
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setError(null);
    const res = await fetch("/api/admin/coupons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, percentOff: Number(form.percentOff), expiresAt: form.expiresAt || null }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) return setError(data.error ?? "Kupon oluşturulamadı");
    setForm({ code: "", percentOff: "20", maxRedemptions: "", expiresAt: "", perUserLimit: "1" });
    router.refresh();
  }
  async function toggle(code: string, active: boolean) {
    await fetch("/api/admin/coupons", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, active }) });
    router.refresh();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
      <div className="card overflow-hidden">
        <div className="border-b border-white/8 px-4 py-3 text-sm font-bold text-white">Kuponlar</div>
        {coupons.length === 0 ? (
          <p className="px-4 py-5 text-center text-[0.78rem] text-white/35">Kupon yok.</p>
        ) : (
          <div className="divide-y divide-white/5">
            {coupons.map((c) => (
              <div key={c.code} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[0.76rem]">
                <span className="font-mono font-bold text-white/85">{c.code}</span>
                <span className="text-white/55">%{c.percentOff}</span>
                <span className="text-white/40">{c.redeemedCount}{c.maxRedemptions ? ` / ${c.maxRedemptions}` : ""} kullanım</span>
                <span className="text-white/30">{c.expiresAt ? new Date(c.expiresAt).toLocaleDateString("tr-TR") : "süresiz"}</span>
                <button className="btn btn-ghost !px-2.5 !py-1 !text-[0.68rem]" onClick={() => void toggle(c.code, !c.active)}>{c.active ? "Pasifleştir" : "Aktifleştir"}</button>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="card space-y-2 p-4">
        <h3 className="text-sm font-bold text-white">Yeni kupon</h3>
        <input className="input uppercase" placeholder="KOD" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
        <div className="grid grid-cols-2 gap-2">
          <input className="input" placeholder="% indirim" inputMode="numeric" value={form.percentOff} onChange={(e) => setForm({ ...form, percentOff: e.target.value })} />
          <input className="input" placeholder="Maks. kullanım" inputMode="numeric" value={form.maxRedemptions} onChange={(e) => setForm({ ...form, maxRedemptions: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input className="input" type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
          <input className="input" placeholder="Kişi başı limit" inputMode="numeric" value={form.perUserLimit} onChange={(e) => setForm({ ...form, perUserLimit: e.target.value })} />
        </div>
        {error && <p className="text-[0.76rem] text-rose-300">{error}</p>}
        <button className="btn btn-primary w-full !py-2" onClick={() => void create()}>Kupon oluştur</button>
      </div>
    </div>
  );
}
