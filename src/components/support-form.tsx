"use client";

import { useState } from "react";

const TOPICS = ["Kurulum", "Ödeme / lisans", "Oyun isteği", "Abonelik", "Diğer"];

export function SupportForm({ defaultEmail = "", defaultName = "" }: { defaultEmail?: string; defaultName?: string }) {
  const [form, setForm] = useState({
    name: defaultName,
    email: defaultEmail,
    topic: "Kurulum",
    message: "",
  });
  const [state, setState] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setState(null);
    const response = await fetch("/api/support", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = (await response.json()) as { ok?: boolean; error?: string; id?: string };
    setBusy(false);
    if (!response.ok || !data.ok) {
      setState({ tone: "error", text: data.error ?? "Mesaj gönderilemedi" });
      return;
    }
    setState({ tone: "success", text: `Talebin alındı (#${data.id?.slice(0, 8)}). WhatsApp üzerinden ortalama 2 dakikada dönüş yapıyoruz.` });
    setForm({ ...form, message: "" });
  }

  return (
    <form onSubmit={submit} className="card p-5">
      <h2 className="text-base font-bold text-white">Destek talebi oluştur</h2>
      <p className="mt-1 text-[0.78rem] text-white/40">Formu doldur, ekibimiz WhatsApp ya da e-posta ile dönsün.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="s-name">Ad soyad</label>
          <input id="s-name" className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
        </div>
        <div>
          <label className="label" htmlFor="s-email">E-posta</label>
          <input id="s-email" type="email" className="input" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required />
        </div>
      </div>
      <div className="mt-3">
        <label className="label" htmlFor="s-topic">Konu</label>
        <select id="s-topic" className="input" value={form.topic} onChange={(event) => setForm({ ...form, topic: event.target.value })}>
          {TOPICS.map((topic) => (
            <option key={topic} value={topic} className="bg-[#141020]">{topic}</option>
          ))}
        </select>
      </div>
      <div className="mt-3">
        <label className="label" htmlFor="s-message">Mesajın</label>
        <textarea
          id="s-message"
          rows={5}
          className="input resize-none"
          value={form.message}
          onChange={(event) => setForm({ ...form, message: event.target.value })}
          placeholder="Yayın programın, cihazın ve yaşadığın sorunu kısaca yaz…"
          required
        />
      </div>
      {state && (
        <p className={`mt-3 text-[0.78rem] leading-relaxed ${state.tone === "error" ? "text-rose-300" : "text-emerald-300"}`}>
          {state.text}
        </p>
      )}
      <button type="submit" disabled={busy} className="btn btn-primary mt-4 w-full">
        {busy ? "Gönderiliyor…" : "Talebi gönder"}
      </button>
    </form>
  );
}
