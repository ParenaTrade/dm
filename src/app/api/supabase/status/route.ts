import { checkSupabaseRest, getSupabaseStatus } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  const status = getSupabaseStatus();
  const rest = status.url ? await checkSupabaseRest() : { ok: false, error: "Supabase yapılandırılmamış" };
  return Response.json({
    ok: true,
    status,
    rest,
    hint: "NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlandığında Realtime aktif olur.",
  });
}
