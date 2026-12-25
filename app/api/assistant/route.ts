import { NextResponse } from "next/server";
import { serviceDb } from "@/lib/serviceDb";
import { decryptKey, generate, type LlmProvider } from "@/lib/llm";

type Msg = { role: "musteri" | "asistan"; text: string };
const clean = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

export async function POST(req: Request) {
  try {
    const b = await req.json();
    const text = clean(b.message, 600);
    const email = clean(b.email, 120) || null;
    const phone = clean(b.phone, 20).replace(/\D/g, "") || null;
    if (!text) return NextResponse.json({ error: "Mesaj boş." }, { status: 400 });
    const db = serviceDb();
    const { data: biz } = await db.from("businesses").select("id,name,category,address,phone").eq("id", clean(b.businessId, 40)).single();
    if (!biz) return NextResponse.json({ error: "İşletme bulunamadı." }, { status: 404 });
    // Basit kötüye kullanım sınırı: işletme başına saatte 60 yeni kayıt, kayıt başına 20 mesaj
    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await db.from("leads").select("id", { count: "exact", head: true }).eq("business_id", biz.id).gte("created_at", since);
    const { data: old } = b.leadId
      ? await db.from("leads").select("*").eq("id", clean(b.leadId, 40)).eq("business_id", biz.id).maybeSingle()
      : { data: null };
    const history: Msg[] = old?.messages ?? [];
    if ((!old && (count ?? 0) >= 60) || history.length >= 40) return NextResponse.json({ error: "Sınıra ulaşıldı, lütfen işletmeyi arayın." }, { status: 429 });
    history.push({ role: "musteri", text });

    let reply = "Mesajınız işletmeye iletildi. İletişim bilginizi bıraktıysanız size dönüş yapılacak.";
    const { data: cfg } = await db.from("llm_providers").select("*").eq("enabled", true).not("api_key_enc", "is", null).limit(1).maybeSingle();
    if (cfg) {
      const prompt = `Sen "${biz.name}" (${biz.category}) işletmesinin yapay zekâ asistanısın. Bilgiler: adres ${biz.address}, telefon ${biz.phone ?? "yok"}.
Bilmediğin fiyat, stok veya randevu saatini uydurma; işletmenin dönüş yapacağını söyle. Randevu onaylama. Kısa ve Türkçe yaz.
Konuşma:\n${history.slice(-8).map((m) => `${m.role}: ${m.text}`).join("\n")}\nasistan:`;
      try { reply = await generate(cfg.provider as LlmProvider, decryptKey(cfg.api_key_enc), cfg.model, prompt); } catch { /* yedek yanıt */ }
    }
    history.push({ role: "asistan", text: reply });

    const consent = Boolean(b.consent) && Boolean(email || phone);
    const row = {
      business_id: biz.id, messages: history,
      kind: ["teklif", "talep", "randevu"].includes(b.kind) ? b.kind : "soru",
      email: email ?? old?.email ?? null, phone: phone ?? old?.phone ?? null,
      marketing_consent: consent || Boolean(old?.marketing_consent),
      consent_at: old?.consent_at ?? (consent ? new Date().toISOString() : null),
    };
    const q = old ? db.from("leads").update(row).eq("id", old.id) : db.from("leads").insert(row);
    const { data, error } = await q.select("id").single();
    if (error) throw error;
    return NextResponse.json({ reply, leadId: data.id });
  } catch {
    return NextResponse.json({ error: "Şu anda yanıt verilemiyor." }, { status: 500 });
  }
}
