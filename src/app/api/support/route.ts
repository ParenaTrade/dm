import { db } from "@/db";
import { supportTickets } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { enforce } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const limited = await enforce(request, "support");
  if (limited) return limited;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const name = String(body.name ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const topic = String(body.topic ?? "Genel").slice(0, 60);
  const message = String(body.message ?? "").trim();

  if (name.length < 2) return Response.json({ ok: false, error: "Adını yaz" }, { status: 400 });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return Response.json({ ok: false, error: "Geçerli bir e-posta gir" }, { status: 400 });
  }
  if (message.length < 10) {
    return Response.json({ ok: false, error: "Mesaj en az 10 karakter olmalı" }, { status: 400 });
  }

  const user = await getCurrentUser().catch(() => null);
  const inserted = await db
    .insert(supportTickets)
    .values({ name, email, topic, message })
    .returning({ id: supportTickets.id });

  return Response.json({ ok: true, id: inserted[0].id, loggedIn: Boolean(user) });
}
