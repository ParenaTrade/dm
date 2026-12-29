"use client";
import { useState } from "react";
import IL_ILCE from "@/lib/data/il-ilce.json";

const IL: Record<string, string[]> = IL_ILCE;
export const INPUT = "w-full rounded-[4px] border border-line bg-surface px-3 py-2 text-sm";

export function IlIlce({ city, district }: { city: string; district: string }) {
  const [c, setC] = useState(city);
  const list = IL[c] ?? [];
  return (
    <div className="grid grid-cols-2 gap-2">
      <select name="city" className={INPUT} value={c} onChange={(e) => setC(e.target.value)}>
        {!IL[c] && <option>{c}</option>}
        {Object.keys(IL).map((n) => <option key={n}>{n}</option>)}
      </select>
      <select name="district" className={INPUT} key={c} defaultValue={district}>
        {/* Listede olmayan mevcut değer (semt) korunur */}
        {c === city && !list.includes(district) && <option>{district}</option>}
        {list.map((n) => <option key={n}>{n}</option>)}
      </select>
    </div>
  );
}

export function Description({ id, value, draft }: { id: string; value: string; draft: (id: string) => Promise<string> }) {
  const [text, setText] = useState(value);
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid gap-1">
      <textarea name="description" rows={3} maxLength={600} className={INPUT} placeholder="Açıklama" value={text} onChange={(e) => setText(e.target.value)} />
      <button type="button" disabled={busy} className="justify-self-start text-sm underline" onClick={async () => {
        setBusy(true);
        try { setText(await draft(id)); } catch { alert("Taslak oluşturulamadı."); }
        setBusy(false);
      }}>{busy ? "Hazırlanıyor…" : "Yapay zekâ taslağı öner (kaydetmeden yayınlanmaz)"}</button>
    </div>
  );
}
