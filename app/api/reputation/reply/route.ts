/**
 * FAZ 6 — Yanıt onay / platform gönderimi (LEVEL 2).
 */
import { NextResponse } from "next/server";
import { businessActorLite } from "@/lib/authz";
import { staffCan } from "@/lib/auth-actions";
import { approveReply, sendReplyToPlatform } from "@/lib/reputation";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const actor = await businessActorLite();
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 });
  if (!staffCan(actor.staffRole, "content.approve")) {
    return NextResponse.json({ error: "Onay yetkisi yok (content.approve)." }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action ?? "approve");
  const inboxId = String(body.inboxId ?? "");
  if (!inboxId) return NextResponse.json({ error: "inboxId gerekli" }, { status: 400 });

  if (action === "approve" || action === "reject") {
    const r = await approveReply({
      businessId: actor.businessId,
      inboxId,
      decision: action,
      actorId: actor.userId,
      replyText: body.replyText != null ? String(body.replyText).slice(0, 4000) : null,
    });
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  }

  if (action === "send") {
    const r = await sendReplyToPlatform({ businessId: actor.businessId, inboxId });
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  }

  return NextResponse.json({ error: "action: approve|reject|send" }, { status: 400 });
}
