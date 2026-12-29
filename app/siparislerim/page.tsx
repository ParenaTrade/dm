import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const STATUS: Record<string, string> = { NEW: "Alındı", CONFIRMED: "Onaylandı", PREPARING: "Hazırlanıyor", READY: "Hazır", COMPLETED: "Tamamlandı", REJECTED: "Reddedildi", CANCELLED: "İptal edildi" };

export default async function MyOrders({ searchParams }: { searchParams: Promise<{ b?: string }> }) {
  const { b } = await searchParams;
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect(`/giris?next=${encodeURIComponent(b ? `/siparislerim?b=${b}` : "/siparislerim")}`);
  let q = db.from("orders").select("id,status,total_cents,created_at,items,businesses(name)").eq("customer_id", user.id).order("created_at", { ascending: false }).limit(30);
  if (b) q = q.eq("business_id", b);
  const { data, error } = await q;
  return (
    <main className="mx-auto max-w-2xl p-4">
      <style>{".snow-canvas{display:none}"}</style>
      <p className="mb-3 text-sm"><Link href="/" className="underline">Ana sayfaya dön</Link></p>
      <h1 className="mb-4 text-xl font-semibold">Siparişlerim</h1>
      {error && <p>Siparişler okunamadı.</p>}
      {!error && !data?.length && <p className="text-muted">Henüz siparişiniz yok.</p>}
      {(data ?? []).map((o) => (
        <article key={o.id} className="border-b border-line py-3 text-sm">
          <p className="font-semibold">{(o.businesses as unknown as { name: string } | null)?.name} · {STATUS[o.status] ?? o.status}</p>
          <p className="text-muted">{new Date(o.created_at).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })} · {(o.total_cents / 100).toLocaleString("tr-TR")} TL</p>
          {(o.items as { name?: string; qty?: number; quantity?: number }[] | null)?.map((i, n) => <p key={n}>{i.qty ?? i.quantity ?? 1} × {i.name}</p>)}
        </article>
      ))}
    </main>
  );
}
