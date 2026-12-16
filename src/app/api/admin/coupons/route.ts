import { eq } from "drizzle-orm";
import { db } from "@/db";
import { coupons } from "@/db/schema";
import { audit } from "@/lib/audit";
import { getAdminUser } from "@/lib/auth";
import { clientIp, jsonError } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const admin = await getAdminUser();
  if (!admin) return jsonError("Yetkisiz", 403);
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const code = String(b.code ?? "").trim().toUpperCase();
  const percentOff = Number(b.percentOff);
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) return jsonError("Kupon kodu 3-30 karakter (harf, rakam, - _) olmalı.");
  if (!Number.isInteger(percentOff) || percentOff < 1 || percentOff > 100) return jsonError("İndirim yüzdesi 1-100 olmalı.");
  const expiresAt = b.expiresAt ? new Date(String(b.expiresAt)) : null;
  if (expiresAt && Number.isNaN(expiresAt.getTime())) return jsonError("Geçersiz son kullanma tarihi.");
  const max = b.maxRedemptions ? Number(b.maxRedemptions) : null;
  const planSlugs = Array.isArray(b.planSlugs) && b.planSlugs.length ? (b.planSlugs as unknown[]).map(String) : null;

  const exists = await db.select({ code: coupons.code }).from(coupons).where(eq(coupons.code, code)).limit(1);
  if (exists[0]) return jsonError("Bu kupon kodu zaten var.", 409);
  await db.insert(coupons).values({
    code,
    percentOff,
    label: String(b.label ?? "").slice(0, 120),
    expiresAt,
    maxRedemptions: max && max > 0 ? max : null,
    perUserLimit: Math.max(1, Number(b.perUserLimit) || 1),
    planSlugs,
  });
  await audit({ actorId: admin.id, action: "coupon.create", entity: "coupon", entityId: code, ip: clientIp(request) });
  return Response.json({ ok: true });
}

export async function PATCH(request: Request) {
  const admin = await getAdminUser();
  if (!admin) return jsonError("Yetkisiz", 403);
  const b = (await request.json().catch(() => ({}))) as { code?: string; active?: boolean };
  if (!b.code || typeof b.active !== "boolean") return jsonError("Geçersiz istek");
  await db.update(coupons).set({ active: b.active }).where(eq(coupons.code, b.code));
  await audit({ actorId: admin.id, action: "coupon.toggle", entity: "coupon", entityId: b.code, meta: { active: b.active }, ip: clientIp(request) });
  return Response.json({ ok: true });
}
