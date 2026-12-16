"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

export function ResetForm() {
  const token = useSearchParams().get("token") ?? "";
  const [password, setPassword] = useState("");
  const [state, setState] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setState(null);
    const res = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    setBusy(false);
    setState(res.ok && data.ok ? { tone: "ok", text: "Şifren güncellendi. Güvenlik için tüm oturumlar kapatıldı; yeniden giriş yap." } : { tone: "error", text: data.error ?? "Şifre güncellenemedi" });
  }

  if (!token) {
    return (
      <div className="card w-full max-w-md p-7 text-center">
        <p className="text-white/70">Sıfırlama bağlantısı eksik ya da hatalı.</p>
        <Link href="/sifremi-unuttum" className="btn btn-primary mt-4">Yeni bağlantı iste</Link>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="card w-full max-w-md p-7">
      <h1 className="text-xl font-extrabold text-white">Yeni şifre belirle</h1>
      <label className="label mt-4" htmlFor="rp-pass">Yeni şifre (en az 8 karakter)</label>
      <input id="rp-pass" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
      {state && <p className={`mt-3 text-[0.8rem] ${state.tone === "ok" ? "text-emerald-300" : "text-rose-300"}`}>{state.text}</p>}
      {state?.tone === "ok" ? (
        <Link href="/giris" className="btn btn-primary mt-4 w-full">Giriş yap</Link>
      ) : (
        <button type="submit" disabled={busy} className="btn btn-primary mt-4 w-full">{busy ? "Kaydediliyor…" : "Şifreyi güncelle"}</button>
      )}
    </form>
  );
}
