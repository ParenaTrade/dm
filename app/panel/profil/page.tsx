import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { serviceDb } from "@/lib/serviceDb";
import { decryptKey, generate, type LlmProvider } from "@/lib/llm";
import { Description, IlIlce, INPUT } from "./fields";

type Biz = Record<string, string | number | null> & { id: string; name: string };

/** Yönetici mi, ya da bu işletmenin sahibi/yöneticisi mi? */
async function access() {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/giris?next=/panel");
  const { data: admin } = await db.rpc("is_admin");
  const { data: staff } = await db.from("business_staff").select("business_id").eq("user_id", user.id).eq("active", true).in("role", ["owner", "manager"]);
  const own = (staff ?? []).map((s) => String(s.business_id));
  return { db, admin: Boolean(admin), own, can: (id: string) => Boolean(admin) || own.includes(id) };
}

async function save(fd: FormData) {
  "use server";
  const { admin, can } = await access();
  const v = (k: string, n = 200) => String(fd.get(k) ?? "").trim().slice(0, n);
  const id = v("id");
  const back = (m: string): never => redirect(`${admin ? "/admin" : "/panel"}?s=profil&m=${m}`);
  if (!can(id)) back("yetki");
  const url = v("cover_image", 500);
  if (url && !url.startsWith("https://")) back("gorsel");
  const lat = Number(v("lat").replace(",", ".")), lng = Number(v("lng").replace(",", "."));
  if ((v("lat") && !(Math.abs(lat) <= 90)) || (v("lng") && !(Math.abs(lng) <= 180))) back("konum");
  const { error } = await serviceDb().from("businesses").update({
    description: v("description", 600) || null, address: v("address", 300), city: v("city"), district: v("district"),
    phone: v("phone", 30) || null, whatsapp: v("whatsapp", 30) || null, cover_image: url || null,
    lat: v("lat") ? lat : null, lng: v("lng") ? lng : null,
  }).eq("id", id);
  revalidatePath("/panel");
  back(error ? "hata" : "ok");
}

async function draft(id: string): Promise<string> {
  "use server";
  if (!(await access()).can(id)) throw new Error("yetki");
  const svc = serviceDb();
  const { data: b } = await svc.from("businesses").select("name,category,district,city").eq("id", id).single();
  const { data: cfg } = await svc.from("llm_providers").select("*").eq("enabled", true).not("api_key_enc", "is", null).limit(1).maybeSingle();
  if (!b || !cfg) throw new Error("yapay zekâ ayarı yok");
  return generate(cfg.provider as LlmProvider, decryptKey(cfg.api_key_enc), cfg.model,
    `"${b.name}" (${b.category}, ${b.district}/${b.city}) için en çok 2 cümlelik Türkçe tanıtım yaz. Verilmeyen hiçbir özellik, ödül, yıl veya iddia ekleme. Yalnız metni yaz.`);
}

export default async function Profile({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { db, admin, own } = await access();
  const q = db.from("businesses").select("*").order("name").limit(200);
  const { data } = admin ? await q : await q.in("id", own);
  const list = (data ?? []) as Biz[];
  const ids = list.map((b) => b.id);
  const [{ data: hours }, { data: prods }, { data: sites }] = await Promise.all([
    db.from("business_hours").select("business_id").in("business_id", ids).limit(2000),
    db.from("products").select("business_id").in("business_id", ids).eq("active", true).limit(10000),
    db.from("business_sites").select("business_id,etbis_no,published").in("business_id", ids),
  ]);
  const rows = list.map((b) => {
    const site = sites?.find((s) => s.business_id === b.id);
    const checks: [string, unknown][] = [
      ["logo/kapak görseli", b.cover_image], ["açıklama", b.description], ["kategori", b.category], ["adres", b.address],
      ["il", b.city], ["ilçe", b.district], ["konum", b.lat && b.lng], ["telefon", b.phone], ["WhatsApp", b.whatsapp],
      ["çalışma saatleri", hours?.some((h) => h.business_id === b.id)], ["menü", prods?.some((p) => p.business_id === b.id)],
      ["web sitesi", site?.published], ["ETBİS", site?.etbis_no],
    ];
    const missing = checks.filter(([, ok]) => !ok).map(([n]) => n);
    return { b, missing, pct: Math.round(((checks.length - missing.length) / checks.length) * 100) };
  }).sort((x, y) => x.pct - y.pct);
  const m = (await searchParams).m;
  const field = (b: Biz, name: string, label: string) => <input name={name} placeholder={label} defaultValue={String(b[name] ?? "")} className={INPUT} />;
  return (
    <div className="mx-auto grid max-w-2xl gap-3 p-4">
      {m && <p>{({ ok: "Kaydedildi.", yetki: "Yetkiniz yok.", gorsel: "Görsel adresi https:// ile başlamalı.", konum: "Konum değeri geçersiz." } as Record<string, string>)[m] ?? "Kaydedilemedi."}</p>}
      {rows.map(({ b, missing, pct }) => (
        <details key={b.id} open={rows.length === 1} className="border-b border-line pb-3">
          <summary>{b.name} · %{pct} dolu</summary>
          <p className="my-2 text-sm text-muted">{missing.length ? `Eksik: ${missing.join(", ")}` : "Eksik bilgi yok."}</p>
          <form action={save} className="grid gap-2">
            <input type="hidden" name="id" value={b.id} />
            <Description id={b.id} value={String(b.description ?? "")} draft={draft} />
            <IlIlce city={String(b.city ?? "")} district={String(b.district ?? "")} />
            {field(b, "address", "Adres")}{field(b, "phone", "Telefon")}{field(b, "whatsapp", "WhatsApp")}
            {field(b, "cover_image", "Kapak görseli adresi (https://…)")}
            <div className="grid grid-cols-2 gap-2">{field(b, "lat", "Enlem")}{field(b, "lng", "Boylam")}</div>
            <button className="rounded-[4px] bg-accent px-3 py-2 text-sm text-white">Kaydet</button>
          </form>
        </details>
      ))}
    </div>
  );
}
