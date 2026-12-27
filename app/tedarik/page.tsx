import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

async function act(fd: FormData) {
  "use server";
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/giris");
  const v = (k: string) => String(fd.get(k) ?? "").trim();
  if (v("op") === "add") { // yalnız admin ekleyebilir (RLS)
    await db.from("supplier_offers").insert({ name: v("name"), unit: v("unit"), price: Number(v("price")), supplier: v("supplier") });
  } else {
    const { data: s } = await db.from("business_staff").select("business_id").eq("user_id", user.id).eq("active", true).limit(1).maybeSingle();
    if (!s) redirect("/isletme-kur");
    await db.from("supply_requests").insert({ business_id: s.business_id, offer_id: v("id") });
  }
  revalidatePath("/tedarik");
}

export default async function Page() {
  const db = await createClient();
  const { data: offers } = await db.from("supplier_offers").select("*").eq("active", true).order("name");
  const { data: admin } = await db.rpc("is_admin");
  const { data: reqs } = await db.from("supply_requests").select("id,offer_id,businesses(name)");
  const i = "rounded border px-2 py-1 text-sm", btn = "rounded bg-black px-3 py-1 text-sm text-white";
  return (
    <main className="mx-auto grid max-w-3xl gap-4 p-4">
      <h1 className="text-xl font-semibold">Tedarik vitrini</h1>
      {!offers?.length && <p className="text-sm">Henüz yayınlanmış teklif yok.</p>}
      {(offers ?? []).map((o) => (
        <form action={act} key={o.id} className="flex items-center justify-between gap-2 border-b py-2 text-sm">
          <input type="hidden" name="id" value={o.id} />
          <span><b>{o.name}</b> · {Number(o.price).toLocaleString("tr-TR")} TL / {o.unit} · {o.supplier}
            {admin && (reqs ?? []).filter((r) => r.offer_id === o.id).map((r) => <em key={r.id} className="block">Talep: {(r.businesses as unknown as { name: string })?.name}</em>)}
          </span>
          {reqs?.some((r) => r.offer_id === o.id) && !admin ? <span>Talep alındı</span> : <button className={btn}>Teklif iste</button>}
        </form>))}
      {admin && (
        <form action={act} className="grid gap-2"><input type="hidden" name="op" value="add" />
          <input name="name" required placeholder="Ürün" className={i} /><input name="unit" required placeholder="Birim (kg, adet)" className={i} />
          <input name="price" required type="number" step="any" min="0.01" placeholder="Birim fiyat" className={i} />
          <input name="supplier" required placeholder="Tedarikçi" className={i} /><button className={btn}>Teklif yayınla</button>
        </form>)}
    </main>);
}
