"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** Token'ı sayfa yüklenince İSTEMCİDE POST ile tüketir; mail tarayıcıları GET'i açıp token'ı yakamaz. */
export function VerifyClient() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const type = params.get("type") ?? "";
  const [state, setState] = useState<"busy" | "ok" | "error">(token ? "busy" : "error");
  const [message, setMessage] = useState(token ? "" : "Doğrulama bağlantısı eksik.");
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    fetch("/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, type }),
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (res.ok && data.ok) setState("ok");
        else {
          setState("error");
          setMessage(data.error ?? "Doğrulanamadı.");
        }
      })
      .catch(() => {
        setState("error");
        setMessage("Bağlantı hatası, sayfayı yenile.");
      });
  }, [token, type]);

  return (
    <div className="card w-full max-w-md p-7 text-center">
      {state === "busy" && <p className="text-white/70">E-postan doğrulanıyor…</p>}
      {state === "ok" && (
        <>
          <p className="text-4xl">✅</p>
          <h1 className="mt-2 text-xl font-extrabold text-white">{type === "change" ? "Yeni e-postan doğrulandı" : "E-postan doğrulandı"}</h1>
          <p className="mt-1 text-sm text-white/50">Artık ödeme yapabilir ve 7 günlük denemeyi başlatabilirsin.</p>
          <Link href="/hesap" className="btn btn-primary mt-5">Hesabıma git</Link>
        </>
      )}
      {state === "error" && (
        <>
          <p className="text-4xl">⚠️</p>
          <h1 className="mt-2 text-lg font-extrabold text-white">Doğrulanamadı</h1>
          <p className="mt-1 text-sm text-white/55">{message}</p>
          <p className="mt-3 text-[0.78rem] text-white/40">Giriş yapıp Hesabım sayfasındaki uyarıdan yeni bir doğrulama e-postası isteyebilirsin.</p>
          <Link href="/hesap" className="btn btn-primary mt-4">Hesabıma git</Link>
        </>
      )}
    </div>
  );
}
