import "server-only";
import { createClient } from "@/lib/supabase/server";

/** key: alan adı ya da işletme kimliği */
export async function findSite(key: string) {
  const db = await createClient();
  const col = key.includes(".") ? "domain" : "business_id";
  const { data } = await db.from("business_sites").select("*, businesses(slug)").eq(col, key).maybeSingle();
  return data as null | { business_id: string; domain: string | null; brand_color: string; headline: string | null; etbis_no: string | null; published: boolean; businesses: { slug: string } };
}
