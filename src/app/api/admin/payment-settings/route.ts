import { eq } from "drizzle-orm";
import { db } from "@/db";
import { bankAccounts, cryptoWallets } from "@/db/schema";
import { audit } from "@/lib/audit";
import { getAdminUser } from "@/lib/auth";
import { clientIp, jsonError } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Kind = "bank" | "crypto";
const table = (kind: Kind) => (kind === "bank" ? bankAccounts : cryptoWallets);

export async function POST(request: Request) {
  const admin = await getAdminUser();
  if (!admin) return jsonError("Yetkisiz", 403);
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;

  if (b.kind === "bank") {
    const iban = String(b.iban ?? "").replace(/\s+/g, "").toUpperCase();
    const currency = String(b.currency ?? "TRY").toUpperCase();
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return jsonError("Geçerli bir IBAN gir.");
    if (currency === "TRY" && !/^TR\d{24}$/.test(iban)) return jsonError("TRY hesabı için TR ile başlayan 26 haneli IBAN gir.");
    const bankName = String(b.bankName ?? "").trim();
    const holder = String(b.accountHolder ?? "").trim();
    if (!bankName || !holder) return jsonError("Banka adı ve hesap sahibi gerekli.");
    const row = await db.insert(bankAccounts).values({ bankName, accountHolder: holder, iban, currency }).returning({ id: bankAccounts.id });
    await audit({ actorId: admin.id, action: "bank.create", entity: "bank_account", entityId: row[0].id, ip: clientIp(request) });
    return Response.json({ ok: true });
  }
  if (b.kind === "crypto") {
    const address = String(b.address ?? "").trim();
    const network = String(b.network ?? "").trim().toUpperCase();
    const asset = String(b.asset ?? "").trim().toUpperCase();
    if (!/^[A-Za-z0-9]{20,100}$/.test(address)) return jsonError("Geçerli bir cüzdan adresi gir.");
    if (!network || !asset) return jsonError("Ağ ve varlık gerekli.");
    const row = await db.insert(cryptoWallets).values({ network, asset, address }).returning({ id: cryptoWallets.id });
    await audit({ actorId: admin.id, action: "wallet.create", entity: "crypto_wallet", entityId: row[0].id, ip: clientIp(request) });
    return Response.json({ ok: true });
  }
  return jsonError("Geçersiz tür");
}

export async function PATCH(request: Request) {
  const admin = await getAdminUser();
  if (!admin) return jsonError("Yetkisiz", 403);
  const b = (await request.json().catch(() => ({}))) as { kind?: Kind; id?: string; active?: boolean };
  if ((b.kind !== "bank" && b.kind !== "crypto") || !b.id || typeof b.active !== "boolean") return jsonError("Geçersiz istek");
  const t = table(b.kind);
  await db.update(t).set({ active: b.active }).where(eq(t.id, b.id));
  await audit({ actorId: admin.id, action: `${b.kind}.toggle`, entity: b.kind, entityId: b.id, meta: { active: b.active }, ip: clientIp(request) });
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  const admin = await getAdminUser();
  if (!admin) return jsonError("Yetkisiz", 403);
  const b = (await request.json().catch(() => ({}))) as { kind?: Kind; id?: string };
  if ((b.kind !== "bank" && b.kind !== "crypto") || !b.id) return jsonError("Geçersiz istek");
  const t = table(b.kind);
  await db.delete(t).where(eq(t.id, b.id));
  await audit({ actorId: admin.id, action: `${b.kind}.delete`, entity: b.kind, entityId: b.id, ip: clientIp(request) });
  return Response.json({ ok: true });
}
