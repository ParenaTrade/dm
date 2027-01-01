import { NextResponse } from "next/server";
import { businessActorLite } from "@/lib/authz";
import { serviceDb } from "@/lib/serviceDb";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const actor = await businessActorLite();
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 });

  const url = new URL(req.url);
  const priority = url.searchParams.get("priority");

  try {
    const db = serviceDb();
    let q = db
      .from("review_inbox")
      .select(
        "id, source, author_name, rating, comment, sentiment, labels, priority, reply_status, reply_draft, status, matched_order_id, received_at, alert_sent_at"
      )
      .eq("business_id", actor.businessId)
      .order("received_at", { ascending: false })
      .limit(50);
    if (priority) q = q.eq("priority", priority);
    const { data, error } = await q;
    if (error) return NextResponse.json({ ok: false, error: error.message, items: [] });
    return NextResponse.json({ ok: true, items: data ?? [] });
  } catch (e) {
    return NextResponse.json({
      ok: false,
      error: e instanceof Error ? e.message : "table missing?",
      items: [],
    });
  }
}
