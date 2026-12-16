"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function CopyField({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      {label && <p className="label !mb-1.5">{label}</p>}
      <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/35 p-1.5 pl-3">
        <code className="min-w-0 flex-1 truncate text-[0.75rem] text-white/70">{value}</code>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            } catch {
              setCopied(false);
            }
          }}
          className="btn btn-ghost shrink-0 !px-3 !py-1.5 !text-[0.7rem]"
        >
          {copied ? "Kopyalandı ✓" : "Kopyala"}
        </button>
      </div>
    </div>
  );
}

export function CancelSubscriptionButton({ subscriptionId }: { subscriptionId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function cancel() {
    if (!window.confirm("Aboneliğin dönem sonunda yenilenmeyecek. Bitiş tarihine kadar erişimin açık kalır. Onaylıyor musun?")) return;
    setBusy(true);
    const response = await fetch("/api/account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cancel", subscriptionId }),
    });
    setBusy(false);
    if (response.ok) {
      setMessage("Abonelik dönem sonunda sona erecek. O tarihe kadar erişimin açık.");
      router.refresh();
    } else {
      setMessage("İşlem tamamlanamadı, tekrar dene.");
    }
  }

  return (
    <div>
      <button type="button" onClick={() => void cancel()} disabled={busy} className="btn btn-ghost !py-2 !text-xs">
        {busy ? "İptal ediliyor…" : "Aboneliği iptal et"}
      </button>
      {message && <p className="mt-2 text-[0.72rem] text-white/50">{message}</p>}
    </div>
  );
}

export function TransferLicenseForm({ verified }: { verified: boolean }) {
  const router = useRouter();
  const [form, setForm] = useState({ email: "", password: "" });
  const [state, setState] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setState(null);
    const response = await fetch("/api/account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "transfer", ...form }),
    });
    const data = (await response.json()) as { ok?: boolean; error?: string; moved?: number };
    setBusy(false);
    if (!response.ok || !data.ok) {
      setState({ tone: "error", text: data.error ?? "Lisans taşınamadı" });
      return;
    }
    setState({ tone: "success", text: `${data.moved ?? 0} kayıt hesabına taşındı.` });
    setForm({ email: "", password: "" });
    router.refresh();
  }

  if (!verified) {
    return <p className="mt-3 text-[0.75rem] text-amber-300">Lisans taşımak için önce e-postanı doğrulamalısın.</p>;
  }

  return (
    <form onSubmit={submit} className="mt-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <input
          value={form.email}
          onChange={(event) => setForm({ ...form, email: event.target.value })}
          type="email"
          required
          placeholder="Eski hesabın e-postası"
          className="input"
          autoComplete="off"
        />
        <input
          value={form.password}
          onChange={(event) => setForm({ ...form, password: event.target.value })}
          type="password"
          required
          placeholder="Eski hesabın şifresi"
          className="input"
          autoComplete="off"
        />
        <button type="submit" disabled={busy} className="btn btn-primary shrink-0">
          {busy ? "Taşınıyor…" : "Lisansı taşı"}
        </button>
      </div>
      {state && <p className={`mt-2 text-[0.75rem] ${state.tone === "error" ? "text-rose-300" : "text-emerald-300"}`}>{state.text}</p>}
      <p className="mt-2 text-[0.7rem] leading-relaxed text-white/30">
        Güvenlik için taşıma, eski hesabın e-postası ve şifresiyle doğrulanır. Yalnızca e-postayla taşıma yapılmaz.
      </p>
    </form>
  );
}

export function TrialButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span>
      <button
        type="button"
        disabled={busy}
        className="btn btn-outline-brand"
        onClick={async () => {
          setBusy(true);
          setError(null);
          const res = await fetch("/api/trial", { method: "POST" });
          const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
          setBusy(false);
          if (!res.ok || !data.ok) return setError(data.error ?? "Deneme başlatılamadı");
          router.refresh();
        }}
      >
        {busy ? "Başlatılıyor…" : "7 gün ücretsiz dene"}
      </button>
      {error && <span className="ml-3 text-[0.75rem] text-rose-300">{error}</span>}
    </span>
  );
}

export function VerifyBanner() {
  const [state, setState] = useState<"idle" | "busy" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");
  async function resend() {
    setState("busy");
    const res = await fetch("/api/auth/resend-verification", { method: "POST" });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (res.ok) setState("sent");
    else {
      setState("error");
      setMessage(data.error ?? "Gönderilemedi");
    }
  }
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-[0.8rem] text-amber-100">
      <p>
        <strong>E-postanı doğrula.</strong> Ödeme yapmak, deneme başlatmak ve lisans taşımak için doğrulanmış e-posta gerekir.
      </p>
      <button type="button" onClick={() => void resend()} disabled={state === "busy" || state === "sent"} className="btn btn-ghost !py-1.5 !text-xs">
        {state === "sent" ? "Gönderildi ✓" : state === "busy" ? "Gönderiliyor…" : "Doğrulama e-postasını tekrar gönder"}
      </button>
      {state === "error" && <p className="w-full text-rose-300">{message}</p>}
    </div>
  );
}

export function RemoveLicenseButton({ gameId }: { gameId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch("/api/library", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ gameId }),
        });
        setBusy(false);
        router.refresh();
      }}
      className="text-[0.72rem] text-white/35 transition hover:text-rose-300"
    >
      {busy ? "…" : "Lisansı kaldır"}
    </button>
  );
}

export function ProfileForm({
  name,
  email,
  tiktokUsername,
  referralCodeValue,
}: {
  name: string;
  email: string;
  tiktokUsername: string;
  referralCodeValue: string;
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    name,
    email,
    tiktokUsername,
    password: "",
    newPassword: "",
  });
  const [state, setState] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setState(null);
    const response = await fetch("/api/account", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = (await response.json()) as { ok?: boolean; error?: string; emailChangePending?: boolean };
    setBusy(false);
    if (!response.ok || !data.ok) {
      setState({ tone: "error", text: data.error ?? "Kaydedilemedi" });
      return;
    }
    setState({ tone: "success", text: data.emailChangePending ? "Kaydedildi. Yeni e-posta adresine bir doğrulama bağlantısı gönderdik; doğrulayana kadar eski e-postan geçerli." : "Hesap bilgilerin güncellendi." });
    setForm({ ...form, password: "", newPassword: "" });
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="card p-5">
      <h2 className="text-sm font-bold text-white">Hesap bilgileri</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="ac-name">Ad soyad</label>
          <input id="ac-name" className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
        </div>
        <div>
          <label className="label" htmlFor="ac-email">E-posta</label>
          <input id="ac-email" type="email" className="input" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required />
        </div>
        <div>
          <label className="label" htmlFor="ac-tiktok">TikTok kullanıcı adı</label>
          <input id="ac-tiktok" className="input" value={form.tiktokUsername} onChange={(event) => setForm({ ...form, tiktokUsername: event.target.value })} placeholder="@kullaniciadi" />
        </div>
        <div>
          <label className="label" htmlFor="ac-referral">Davet kodun</label>
          <input id="ac-referral" className="input uppercase" value={referralCodeValue} readOnly />
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="ac-pass">Mevcut şifre</label>
          <input id="ac-pass" type="password" className="input" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder="Değiştirmeyeceksen boş bırak" />
        </div>
        <div>
          <label className="label" htmlFor="ac-newpass">Yeni şifre</label>
          <input id="ac-newpass" type="password" className="input" value={form.newPassword} onChange={(event) => setForm({ ...form, newPassword: event.target.value })} placeholder="En az 8 karakter" />
        </div>
      </div>
      {state && (
        <p className={`mt-3 text-[0.78rem] ${state.tone === "error" ? "text-rose-300" : "text-emerald-300"}`}>{state.text}</p>
      )}
      <button type="submit" disabled={busy} className="btn btn-primary mt-4">
        {busy ? "Kaydediliyor…" : "Değişiklikleri kaydet"}
      </button>
    </form>
  );
}
