"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Mode = "login" | "signup";

export function AuthForm({ nextPath = "/hesap" }: { nextPath?: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    tiktokUsername: "",
    referredBy: "",
    accepted: false,
  });

  function update(key: keyof typeof form, value: string | boolean) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(payload?: { email: string; password: string }) {
    setError(null);
    setLoading(true);
    const endpoint = payload ? "/api/auth/login" : mode === "login" ? "/api/auth/login" : "/api/auth/signup";
    const body = payload ?? {
      name: form.name,
      email: form.email,
      password: form.password,
      tiktokUsername: form.tiktokUsername,
      referredBy: form.referredBy,
    };

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) {
        setError(data.error ?? "İşlem tamamlanamadı");
        setLoading(false);
        return;
      }
      router.push(nextPath);
      router.refresh();
    } catch {
      setError("Bağlantı hatası, tekrar dene.");
      setLoading(false);
    }
  }

  return (
    <div className="card p-6 sm:p-7">
      <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/30 p-1">
        {(["login", "signup"] as Mode[]).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => {
              setMode(item);
              setError(null);
            }}
            className={`rounded-lg py-2 text-[0.8rem] font-semibold transition ${
              mode === item ? "bg-gradient-to-r from-[#ff2d5e] to-[#ff6a58] text-white" : "text-white/50 hover:text-white"
            }`}
          >
            {item === "login" ? "Giriş yap" : "Kayıt ol"}
          </button>
        ))}
      </div>

      <form
        className="space-y-3.5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {mode === "signup" && (
          <div>
            <label className="label" htmlFor="name">Ad soyad</label>
            <input
              id="name"
              className="input"
              value={form.name}
              onChange={(event) => update("name", event.target.value)}
              placeholder="Berk Yılmaz"
              required
            />
          </div>
        )}
        <div>
          <label className="label" htmlFor="email">E-posta</label>
          <input
            id="email"
            type="email"
            className="input"
            value={form.email}
            onChange={(event) => update("email", event.target.value)}
            placeholder="ornek@mail.com"
            required
          />
        </div>
        <div>
          <label className="label" htmlFor="password">Şifre</label>
          <input
            id="password"
            type="password"
            className="input"
            value={form.password}
            onChange={(event) => update("password", event.target.value)}
            placeholder="En az 8 karakter"
            required
          />
        </div>
        {mode === "signup" && (
          <>
            <div>
              <label className="label" htmlFor="tiktok">TikTok kullanıcı adı (opsiyonel)</label>
              <input
                id="tiktok"
                className="input"
                value={form.tiktokUsername}
                onChange={(event) => update("tiktokUsername", event.target.value)}
                placeholder="@kullaniciadi"
              />
            </div>
            <div>
              <label className="label" htmlFor="ref">Davet kodu (opsiyonel)</label>
              <input
                id="ref"
                className="input uppercase"
                value={form.referredBy}
                onChange={(event) => update("referredBy", event.target.value)}
                placeholder="BERK77"
              />
            </div>
            <label className="flex cursor-pointer items-start gap-2 text-[0.72rem] leading-relaxed text-white/45">
              <input
                type="checkbox"
                checked={form.accepted}
                onChange={(event) => update("accepted", event.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-[#ff2d5e]"
                required
              />
              <span>
                <Link href="/mesafeli-satis" className="text-white/70 underline">Kullanım koşulları</Link> ve <Link href="/gizlilik" className="text-white/70 underline">gizlilik politikasını</Link>
                okudum. TikTok ile resmi bağlantı olmadığını biliyorum.
              </span>
            </label>
          </>
        )}

        {error && (
          <p className="rounded-xl border border-rose-400/30 bg-rose-400/10 px-3 py-2 text-[0.78rem] text-rose-200">{error}</p>
        )}

        {mode === "login" && (
          <p className="text-right text-[0.72rem]">
            <Link href="/sifremi-unuttum" className="text-[#ff8aa5] underline">Şifremi unuttum</Link>
          </p>
        )}

        <button type="submit" disabled={loading} className="btn btn-primary w-full !py-3">
          {loading ? "İşleniyor…" : mode === "login" ? "Giriş yap" : "Ücretsiz hesap aç"}
        </button>
      </form>

    </div>
  );
}
