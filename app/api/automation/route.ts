import { NextResponse } from "next/server";
import { serviceDb } from "@/lib/serviceDb";
import { send } from "@/lib/send";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const db = serviceDb();
  const stop = url.searchParams.get("cik");
  if (stop) { // abonelikten çıkış: aynı kişinin o işletmedeki tüm kayıtları
    const { data: l } = await db.from("leads").select("business_id,email,phone").eq("id", stop).maybeSingle();
    if (l) for (const k of ["email", "phone"] as const)
      if (l[k]) await db.from("leads").update({ marketing_consent: false }).eq("business_id", l.business_id).eq(k, l[k]);
    return new NextResponse("Kampanya listesinden çıkarıldınız.", { headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`)
    return NextResponse.json({ error: "yetkisiz" }, { status: 401 });
  let followUps = 0, campaigns = 0;

  // 1) 24 saattir 'yeni' duran teklif/talep/randevu için bir kez bilgilendirme
  const before = new Date(Date.now() - 86400_000).toISOString();
  const { data: due } = await db.from("leads").select("id,email,phone,kind,businesses(name)")
    .eq("status", "yeni").neq("kind", "soru").is("followed_up_at", null).lt("created_at", before).limit(30);
  for (const l of due ?? []) {
    const name = (l.businesses as unknown as { name: string }).name;
    if (await send(l, `${name}: ${l.kind} isteğiniz kayıtlı, dönüş için takipte.`)) {
      await db.from("leads").update({ followed_up_at: new Date().toISOString() }).eq("id", l.id); followUps++;
    }
  }

  // 2) Son 7 günün kampanyaları, yalnız izin verenlere, kişi başı bir kez
  const week = new Date(Date.now() - 7 * 86400_000).toISOString();
  const { data: list } = await db.from("broadcasts").select("*").gte("created_at", week);
  for (const c of list ?? []) {
    const { data: people } = await db.from("leads").select("id,email,phone").eq("business_id", c.business_id).eq("marketing_consent", true).limit(500);
    for (const p of people ?? []) {
      if (campaigns >= 50) break;
      const contact = p.email || p.phone;
      if (!contact) continue;
      const { error } = await db.from("broadcast_sends").insert({ broadcast_id: c.id, contact });
      if (error) continue; // daha önce gönderildi
      if (await send(p, `${c.body} | Çıkmak için: ${url.origin}/api/automation?cik=${p.id}`)) campaigns++;
      else await db.from("broadcast_sends").delete().eq("broadcast_id", c.id).eq("contact", contact);
    }
  }
  return NextResponse.json({ followUps, campaigns });
}
