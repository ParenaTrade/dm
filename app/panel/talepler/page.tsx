import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { send } from "@/lib/send";

async function ctx() {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/giris");
  const { data } = await db.from("business_staff").select("business_id").eq("user_id", user.id).eq("active", true).limit(1).maybeSingle();
  return { db, biz: (data?.business_id ?? "") as string };
}
async function act(fd: FormData) {
  "use server";
  const { db, biz } = await ctx();
  if (!biz) return;
  const v = (k: string) => String(fd.get(k) ?? "").trim();
  const op = v("op");
  if (op === "close") await db.from("leads").update({ status: "kapandi" }).eq("id", v("id")).eq("business_id", biz);
  if (op === "reply" && v("text")) {
    const { data: l } = await db.from("leads").select("email,phone,messages").eq("id", v("id")).eq("business_id", biz).single();
    if (!l) return;
    const text = v("text").slice(0, 500);
    const sent = await send(l, text);
    await db.from("leads").update({ status: "takipte", messages: [...(l.messages as object[]), { role: sent ? "isletme" : "isletme (GÖNDERİLEMEDİ)", text }] }).eq("id", v("id")).eq("business_id", biz);
  }
  if (op === "quote") await db.from("supply_requests").insert({ business_id: biz, offer_id: v("id") });
  if (op === "campaign") await db.from("broadcasts").insert({ business_id: biz, body: v("body") });
  if (op === "item") await db.from("supply_items").insert({ business_id: biz, name: v("name"), monthly_qty: Number(v("qty")), current_price: Number(v("cur")), offer_price: v("offer") ? Number(v("offer")) : null, supplier: v("supplier") });
  revalidatePath("/panel");
}

export default async function Page() {
  const { db, biz } = await ctx();
  if (!biz) return <p className="p-4 text-sm">Bu hesaba bağlı işletme yok.</p>;
  const { data: leads } = await db.from("leads").select("*").eq("business_id", biz).order("created_at", { ascending: false }).limit(50);
  const { data: items } = await db.from("supply_items").select("*").eq("business_id", biz);
  const i = "rounded border px-2 py-1 text-sm", btn = "rounded bg-black px-3 py-1 text-sm text-white";
  return (
    <main className="mx-auto grid max-w-3xl gap-8 p-4">
      <section><h1 className="text-xl font-semibold">Talepler</h1>
        {(leads ?? []).map((l) => (
          <form action={act} key={l.id} className="border-b py-2 text-sm">
            <input type="hidden" name="op" value="close" /><input type="hidden" name="id" value={l.id} />
            <b>{l.kind} · {l.status}</b> {l.email} {l.phone}
            {(l.messages as { role: string; text: string }[]).map((m, n) => <p key={n}>{m.role}: {m.text}</p>)}
            {l.status !== "kapandi" && <button className={btn}>Kapat</button>}
          </form>))}
        {(leads ?? []).filter((l) => l.status !== "kapandi" && (l.email || l.phone)).map((l) => (
          <form action={act} key={`r-${l.id}`} className="mt-2 flex gap-2">
            <input type="hidden" name="op" value="reply" /><input type="hidden" name="id" value={l.id} />
            <input name="text" required maxLength={500} placeholder={`${l.email || l.phone} için cevap`} className={`${i} flex-1`} /><button className={btn}>Gönder</button>
          </form>))}
      </section>
      <form action={act} className="grid gap-2"><h2 className="font-semibold">Kampanya gönder</h2>
        <input type="hidden" name="op" value="campaign" />
        <textarea name="body" required minLength={5} maxLength={500} className={i} /><button className={btn}>Kuyruğa al</button>
      </form>
      <section><h2 className="font-semibold">Sürekli alınan ürünler</h2>
        {(items ?? []).map((x) => <p key={x.id} className="text-sm">{x.name}: {x.offer_price != null ? `${x.supplier} teklifiyle aylık fark ${((x.current_price - x.offer_price) * x.monthly_qty).toLocaleString("tr-TR")} TL` : "teklif bekliyor"}</p>)}
        <form action={act} className="mt-2 grid gap-2"><input type="hidden" name="op" value="item" />
          <input name="name" required placeholder="Ürün" className={i} />
          <input name="qty" required type="number" step="any" min="0.01" placeholder="Aylık miktar" className={i} />
          <input name="cur" required type="number" step="any" placeholder="Şimdiki birim fiyat" className={i} />
          <input name="offer" type="number" step="any" placeholder="Teklif birim fiyatı" className={i} />
          <input name="supplier" placeholder="Tedarikçi" className={i} /><button className={btn}>Ekle</button>
        </form>
      </section>
    </main>);
}
