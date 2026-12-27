import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { serviceDb } from "@/lib/serviceDb";
import { addDomain, dnsRecords } from "@/lib/vercel";

async function connect(fd: FormData) {
  "use server";
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/giris?next=/panel/site");
  const id = String(fd.get("id"));
  const domain = String(fd.get("domain") ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  const { data: admin } = await db.rpc("is_admin");
  const back = (m: string): never => redirect(`${admin ? "/admin" : "/panel"}?s=site&m=${m}`);
  const { data: staff } = await db.from("business_staff").select("role").eq("user_id", user.id).eq("business_id", id).eq("active", true).maybeSingle();
  if (!admin && !["owner", "manager"].includes(staff?.role ?? "")) back("yetki");
  const main = (process.env.MAIN_HOSTS ?? "").split(",").map((h) => h.trim());
  if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(domain) || domain.endsWith("vercel.app") || main.some((h) => h && (domain === h || domain.endsWith(`.${h}`)))) back("alan-adi");
  const svc = serviceDb();
  const { data: old } = await svc.from("business_sites").select("domain").eq("business_id", id).maybeSingle();
  if (old?.domain && old.domain !== domain && !admin) back("degisim");
  const { error } = await svc.from("business_sites").upsert({ business_id: id, domain });
  if (error) back("kullanimda");
  const r = await addDomain(domain).catch(() => ({ ok: false, data: {} as { error?: { code?: string } } }));
  if (!r.ok && r.data?.error?.code !== "domain_already_in_use_by_this_project") {
    const exists = await dnsRecords(domain).catch(() => null);
    if (!exists?.records.length || old?.domain !== domain) {
      await svc.from("business_sites").update({ domain: old?.domain ?? null }).eq("business_id", id);
      back("vercel");
    }
  }
  await addDomain(`www.${domain}`, domain).catch(() => null);
  back("ok");
}

export default async function Domain({ id, domain }: { id: string; domain?: string | null }) {
  const dns = domain ? await dnsRecords(domain).catch(() => null) : null;
  return (
    <form action={connect} className="mt-2 grid gap-2 text-sm">
      <input type="hidden" name="id" value={id} />
      <input name="domain" required placeholder="alanadi.com" defaultValue={domain ?? ""} className="rounded border px-2 py-1" />
      <button className="rounded bg-accent px-3 py-1 text-white">Alan adını bağla</button>
      {dns && (dns.ready ? <p>Alan adı bağlı.</p> : <div><p>Natro DNS ayarlarına şu kayıtları ekleyin:</p>{dns.records.map((r) => <code key={r} className="block">{r}</code>)}</div>)}
    </form>
  );
}
