"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CopyField } from "@/components/account-actions";

export type SessionView = { id: string; label: string; status: string; liveUrl: string };

/** Lisans başına yayın oturumları: oluştur, başlat/durdur, sil, yayın linkini kopyala. */
export function SessionPanel({
  libraryItemId,
  sessions: initial,
  limit,
  disabled,
}: {
  libraryItemId: string;
  sessions: SessionView[];
  limit: number;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [sessions, setSessions] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function call(body: Record<string, unknown>, key: string) {
    setBusy(key);
    setMessage(null);
    try {
      const response = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string; session?: SessionView & { status: string } };
      if (!response.ok || !data.ok) {
        setMessage(data.error ?? "İşlem tamamlanamadı");
        return null;
      }
      return data;
    } catch {
      setMessage("Bağlantı hatası, tekrar dene.");
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function create() {
    const data = await call({ action: "create", libraryItemId }, "create");
    if (data?.session) {
      setSessions((list) => [...list, data.session!]);
      router.refresh();
    }
  }

  async function toggle(session: SessionView) {
    const next = session.status === "running" ? "stop" : "start";
    const data = await call({ action: next, sessionId: session.id }, session.id);
    if (data?.session) {
      setSessions((list) => list.map((s) => (s.id === session.id ? { ...s, status: data.session!.status } : s)));
    }
  }

  async function remove(session: SessionView) {
    if (!window.confirm("Bu oturum ve yayın bağlantısı silinecek. Onaylıyor musun?")) return;
    const data = await call({ action: "delete", sessionId: session.id }, session.id);
    if (data) setSessions((list) => list.filter((s) => s.id !== session.id));
  }

  return (
    <div className="mt-3 space-y-2 border-t border-white/8 pt-3">
      <div className="flex items-center justify-between">
        <p className="text-[0.6rem] font-bold uppercase tracking-[0.16em] text-white/30">
          Yayın oturumları ({sessions.length}/{limit})
        </p>
        {sessions.length < limit && !disabled && (
          <button type="button" onClick={() => void create()} disabled={busy !== null} className="btn btn-ghost !px-3 !py-1.5 !text-[0.7rem]">
            {busy === "create" ? "Oluşturuluyor…" : "+ Oturum aç"}
          </button>
        )}
      </div>
      {sessions.length === 0 && (
        <p className="text-[0.74rem] text-white/40">Yayın bağlantısı almak için bir oturum aç.</p>
      )}
      {sessions.map((session) => (
        <div key={session.id} className="rounded-xl border border-white/8 bg-black/20 p-2.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[0.78rem] font-semibold text-white/80">{session.label}</span>
            <span
              className={`chip !text-[0.6rem] ${session.status === "running" ? "!border-emerald-400/25 !bg-emerald-400/10 !text-emerald-300" : ""}`}
            >
              {session.status === "running" ? "Çalışıyor" : "Durdu"}
            </span>
          </div>
          <CopyField value={session.liveUrl} />
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => void toggle(session)}
              disabled={busy !== null || (disabled && session.status !== "running")}
              className="btn btn-primary !px-3 !py-1.5 !text-[0.7rem]"
            >
              {busy === session.id ? "…" : session.status === "running" ? "■ Durdur" : "▶ Başlat"}
            </button>
            <a href={session.liveUrl} target="_blank" rel="noreferrer" className="btn btn-ghost !px-3 !py-1.5 !text-[0.7rem]">
              Önizle
            </a>
            <button type="button" onClick={() => void remove(session)} disabled={busy !== null} className="btn btn-ghost ml-auto !px-3 !py-1.5 !text-[0.7rem]">
              Sil
            </button>
          </div>
        </div>
      ))}
      {message && <p className="text-[0.72rem] text-amber-200/80">{message}</p>}
    </div>
  );
}
