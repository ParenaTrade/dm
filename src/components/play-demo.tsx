"use client";

import { CoverImage } from "@/components/cover-image";
import { useCallback, useState } from "react";
import { formatNumber } from "@/lib/format";

type ChatItem = { id: string; handle: string; text: string; tone: "comment" | "gift" | "like" | "follow" };

const INITIAL: ChatItem[] = [
  { id: "1", handle: "elif_k", text: "beni de ekle!", tone: "comment" },
  { id: "2", handle: "mert42", text: "gül gönderdi 🌹", tone: "gift" },
  { id: "3", handle: "zeynep.a", text: "120 beğeni attım", tone: "like" },
  { id: "4", handle: "onur_t", text: "takip etti ⭐", tone: "follow" },
  { id: "5", handle: "sudenaz", text: "sıra bende mi?", tone: "comment" },
];

const TONES: Record<ChatItem["tone"], string> = {
  comment: "border-white/10 bg-white/[0.06] text-white/80",
  gift: "border-amber-400/30 bg-amber-400/12 text-amber-200",
  like: "border-pink-400/30 bg-pink-400/12 text-pink-200",
  follow: "border-sky-400/30 bg-sky-400/12 text-sky-200",
};

export function PlayDemo({
  gameTitle,
  gameSlug,
  coverUrl,
  accent,
  viewerSeed,
  handle,
}: {
  gameTitle: string;
  gameSlug: string;
  coverUrl: string;
  accent: string;
  viewerSeed: number;
  handle?: string | null;
}) {
  const [chat, setChat] = useState<ChatItem[]>(INITIAL);
  const [message, setMessage] = useState("");
  const [likes, setLikes] = useState(0);
  const [viewers, setViewers] = useState(1240 + (viewerSeed % 400));
  const [sending, setSending] = useState(false);

  const pushEvent = useCallback(
    async (type: ChatItem["tone"], text: string) => {
      const name = handle?.replace(/^@/, "") || "misafir_izleyici";
      setChat((current) => [
        { id: `${Date.now()}-${Math.random()}`, handle: name, text, tone: type },
        ...current,
      ].slice(0, 8));

      // Önizleme yalnızca ekranda simüle edilir; veritabanına olay yazılmaz.
    },
    [handle],
  );

  async function send() {
    if (!message.trim() || sending) return;
    setSending(true);
    await pushEvent("comment", message.trim());
    setMessage("");
    setSending(false);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
      <div className="relative overflow-hidden rounded-3xl border border-white/12 bg-[#0a0810]">
        <div className="relative aspect-[16/11] w-full">
          {coverUrl ? (
            <CoverImage src={coverUrl} alt={gameTitle} sizes="(max-width: 1024px) 100vw, 640px" className="object-cover opacity-70" fallback={<div className="absolute inset-0" style={{ background: `radial-gradient(circle at 30% 20%, ${accent}, #140a1e 75%)` }} />} />
          ) : (
            <div className="absolute inset-0" style={{ background: `radial-gradient(circle at 30% 20%, ${accent}, #140a1e 75%)` }} />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#08060d] via-[#08060d]/40 to-transparent" />
          <div className="absolute inset-x-0 top-0 flex items-center justify-between p-3">
            <span className="flex items-center gap-1.5 rounded-md bg-gradient-to-r from-[#ff2d5e] to-[#ff6a8b] px-2 py-1 text-[0.6rem] font-bold uppercase tracking-wide text-white">
              <span className="h-1.5 w-1.5 rounded-full bg-white" /> Canlı önizleme
            </span>
            <span className="rounded-md bg-black/55 px-2 py-1 text-[0.65rem] font-semibold text-white/85 backdrop-blur">
              👁 {formatNumber(viewers)}
            </span>
          </div>
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3">
            <div>
              <p className="text-[0.66rem] font-semibold uppercase tracking-[0.18em] text-white/50">Şu an oynuyor</p>
              <p className="text-lg font-extrabold leading-tight text-white">{gameTitle}</p>
              <p className="text-[0.7rem] text-white/50">@{handle?.replace(/^@/, "") || "tikmax_yayin"}</p>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setLikes((value) => value + 1);
                  setViewers((value) => value + 1);
                  void pushEvent("like", "beğeni gönderdi");
                }}
                className="grid h-10 w-10 place-items-center rounded-full bg-white/12 text-lg backdrop-blur transition hover:bg-[#ff2d5e]"
                aria-label="Beğen"
              >
                ❤️
              </button>
              <span className="text-[0.65rem] font-semibold text-white/70">{formatNumber(likes)}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-white/8 p-3">
          <button type="button" onClick={() => void pushEvent("gift", "Gül gönderdi 🌹")} className="btn btn-ghost !px-3 !py-1.5 !text-xs">
            🌹 Gül
          </button>
          <button type="button" onClick={() => void pushEvent("gift", "TikTok jetonu gönderdi 💎")} className="btn btn-ghost !px-3 !py-1.5 !text-xs">
            💎 Jeton
          </button>
          <button type="button" onClick={() => void pushEvent("follow", "takip etti ⭐")} className="btn btn-ghost !px-3 !py-1.5 !text-xs">
            ⭐ Takip
          </button>
          <span className="ml-auto text-[0.65rem] text-white/35">Demo · TikTok bağlantısı simüle ediliyor</span>
        </div>
      </div>

      <div className="flex flex-col rounded-3xl border border-white/12 bg-[#0c0a13] p-3">
        <div className="flex items-center justify-between px-1 pb-2">
          <p className="text-[0.7rem] font-bold uppercase tracking-[0.18em] text-white/40">Canlı yorumlar</p>
          <span className="flex items-center gap-1 text-[0.65rem] text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> bağlı
          </span>
        </div>
        <div className="hide-scrollbar flex-1 space-y-1.5 overflow-y-auto px-0.5">
          {chat.map((item) => (
            <div key={item.id} className={`fade-up rounded-xl border px-2.5 py-1.5 text-[0.75rem] ${TONES[item.tone]}`}>
              <span className="font-semibold">@{item.handle}</span>{" "}
              <span className="opacity-80">{item.text}</span>
            </div>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <input
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void send();
            }}
            placeholder="Yorum yaz, oyuna gir…"
            className="input !py-2 !text-xs"
          />
          <button type="button" onClick={() => void send()} disabled={sending} className="btn btn-primary !px-4 !py-2 !text-xs">
            Gönder
          </button>
        </div>
      </div>
    </div>
  );
}
