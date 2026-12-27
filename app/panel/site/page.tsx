import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import Domain from "./domain";

async function save(fd: FormData) {
  "use server";
  const db = await createClient();
  const v = (k: string) => String(fd.get(k) ?? "").trim();
  const row: Record<string, unknown> = { business_id: v("id"), brand_color: v("color"), headline: v("headline") || null, etbis_no: v("etbis") || null };
  const { data: admin } = await db.rpc("is_admin");
  if (admin) Object.assign(row, { paid_until: v("paid") || null, published: fd.get("published") === "on" });
  const { error } = await db.from("business_sites").upsert(row); // yetki RLS'te
  revalidatePath("/panel");
  redirect(`${admin ? "/admin" : "/panel"}?s=site&m=${error ? "hata" : "ok"}`);
}

export default async function Page({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/giris?next=/panel/site");
  const { data: admin } = await db.rpc("is_admin");
  const { data: staff } = await db.from("business_staff").select("business_id").eq("user_id", user.id).eq("active", true);
  const q = db.from("businesses").select("id,name").order("name").limit(200);
  const { data: list } = admin ? await q : await q.in("id", (staff ?? []).map((s) => s.business_id));
  const { data: sites } = await db.from("business_sites").select("*");
  const i = "rounded border px-2 py-1 text-sm";
  const m = (await searchParams).m;
  return (
    <main className="mx-auto grid max-w-2xl gap-4 p-4">
      <h1 className="text-xl font-semibold">Web sitesi ayarları</h1>
      {m && <p>{({ ok: "Kaydedildi.", yetki: "Yetkiniz yok.", "alan-adi": "Alan adı geçersiz.", degisim: "Alan adı değişikliği için yöneticiye yazın.", kullanimda: "Bu alan adı kullanımda.", vercel: "Alan adı Vercel'e eklenemedi." } as Record<string, string>)[m] ?? "Kaydedilemedi."}</p>}
      {(list ?? []).map((b) => {
        const s = sites?.find((x) => x.business_id === b.id);
        return (
          <details key={b.id} open={!admin} className="border-b pb-3"><summary>{b.name} {s?.published ? "· yayında" : ""}</summary>
            <form action={save} className="mt-2 grid gap-2">
              <input type="hidden" name="id" value={b.id} />
              <label className="text-sm">Marka rengi <input type="color" name="color" defaultValue={s?.brand_color ?? "#ff2d5e"} /></label>
              <input name="headline" placeholder="Ana başlık" defaultValue={s?.headline ?? ""} className={i} />
              <input name="etbis" placeholder="ETBİS bilgisi" defaultValue={s?.etbis_no ?? ""} className={i} />
              {admin && <><label className="text-sm">Aylık ücret ödendi (bitiş) <input type="date" name="paid" defaultValue={s?.paid_until ?? ""} className={i} /></label>
                <label className="text-sm"><input type="checkbox" name="published" defaultChecked={s?.published} /> Yayında</label></>}
              <button className="rounded bg-accent px-3 py-1 text-sm text-white">Kaydet</button>
              {s && <a href={`/site/${b.id}`} className="text-sm underline">Önizle</a>}
            </form>
            <Domain id={b.id} domain={s?.domain} />
          </details>);
      })}
    </main>);
}
