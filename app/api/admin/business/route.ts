import { createClient } from "@/lib/supabase/server";

export async function DELETE(req: Request) {
  // Başka siteden gelen istekleri reddet
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return Response.json({ error: "Geçersiz istek." }, { status: 403 });
  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  if (!id) return Response.json({ error: "İşletme seçilmedi." }, { status: 400 });
  const db = await createClient();
  const { error } = await db.rpc("admin_delete_business", { p_id: id }); // yetki fonksiyonda
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json({ ok: true });
}
