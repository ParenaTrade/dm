"use client";

import Link from "next/link";
import { useState } from "react";

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setState(null);
    const res = await fetch("/api/auth/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; message?: string };
    setBusy(false);
    setState(res.ok && data.ok ? { tone: "ok", text: data.message ?? "Bağlantı gönderildi." } : { tone: "error", text: data.error ?? "İstek gönderilemedi" });
  }

  return (
    <form onSubmit={submit} className="card w-full max-w-md p-7">
      <h1 className="text-xl font-extrabold text-white">Şifremi unuttum</h1>
      <p className="mt-1 text-sm text-white/50">E-postanı yaz, sana şifre sıfırlama bağlantısı gönderelim.</p>
      <label className="label mt-4" htmlFor="fp-email">E-posta</label>
      <input id="fp-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="ornek@mail.com" />
      {state && <p className={`mt-3 text-[0.8rem] ${state.tone === "ok" ? "text-emerald-300" : "text-rose-300"}`}>{state.text}</p>}
      <button type="submit" disabled={busy} className="btn btn-primary mt-4 w-full">{busy ? "Gönderiliyor…" : "Bağlantı gönder"}</button>
      <p className="mt-3 text-center text-[0.75rem] text-white/40"><Link href="/giris" className="underline">Giriş sayfasına dön</Link></p>
    </form>
  );
}
