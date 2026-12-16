"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function LibraryButton({
  gameId,
  inLibrary,
  isFree,
  loggedIn,
  slug,
}: {
  gameId: string;
  inLibrary: boolean;
  isFree: boolean;
  loggedIn: boolean;
  slug: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [added, setAdded] = useState(inLibrary);

  async function toggle() {
    if (!loggedIn) {
      router.push(`/giris?next=/oyunlar/${slug}`);
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/library", {
        method: added ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string; needPlan?: boolean };
      if (!response.ok || !data.ok) {
        setMessage(data.error ?? "İşlem tamamlanamadı");
        return;
      }
      setAdded(!added);
      setMessage(added ? "Kütüphaneden çıkarıldı." : "Oyun kütüphanene eklendi.");
      startTransition(() => router.refresh());
    } catch {
      setMessage("Bağlantı hatası, tekrar dene.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" onClick={() => void toggle()} disabled={busy || pending} className="btn btn-primary w-full !py-3">
        {busy ? "İşleniyor…" : added ? "Kütüphanemde ✓" : isFree ? "Ücretsiz kütüphaneye ekle" : "Kütüphaneye ekle"}
      </button>
      {message && <p className="mt-2 text-center text-[0.72rem] text-white/45">{message}</p>}
    </div>
  );
}
