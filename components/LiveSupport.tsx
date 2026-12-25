"use client";
import { useState } from "react";

export default function LiveSupport({ businessId }: { businessId: string }) {
  const [log, setLog] = useState<string[]>([]);
  const [leadId, setLeadId] = useState<string>();
  const [f, setF] = useState({ message: "", kind: "soru", email: "", phone: "", consent: false });
  const [busy, setBusy] = useState(false);
  const field = "w-full rounded-lg border border-line-soft px-3 py-2 text-sm";
  async function send() {
    if (!f.message.trim()) return;
    setBusy(true);
    try {
      const r = await fetch("/api/assistant", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...f, businessId, leadId }) });
      const j = await r.json();
      setLog((l) => [...l, `Siz: ${f.message}`, j.reply ? `Asistan: ${j.reply}` : j.error]);
      if (j.leadId) { setLeadId(j.leadId); setF({ ...f, message: "" }); }
    } catch { setLog((l) => [...l, "Bağlantı hatası."]); }
    setBusy(false);
  }
  return (
    <div className="mt-4 grid gap-2 rounded-xl border border-line-soft p-4">
      <p className="text-sm font-semibold">Canlı destek (yapay zekâ)</p>
      <div className="grid max-h-60 gap-1 overflow-y-auto text-sm">{log.map((m, i) => <p key={i}>{m}</p>)}</div>
      <select className={field} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
        <option value="soru">Soru</option><option value="teklif">Teklif</option><option value="talep">Talep</option><option value="randevu">Randevu</option>
      </select>
      <textarea className={field} placeholder="Mesajınız" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} />
      <input className={field} placeholder="E-posta (isteğe bağlı)" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      <input className={field} placeholder="Telefon 05… (isteğe bağlı)" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
      <label className="text-xs"><input type="checkbox" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} /> Bu işletmeden kampanya mesajı almayı kabul ediyorum.</label>
      <button className="rounded-lg bg-black px-3 py-2 text-sm text-white" disabled={busy} onClick={send}>{busy ? "Yanıtlanıyor…" : "Gönder"}</button>
    </div>
  );
}
