import { startTrial, trialEligibility } from "@/lib/account";
import { getCurrentUser } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** 7 günlük deneme: ödeme akışından geçmez; doğrulanmış e-posta, ömür boyu tek. */
export async function POST() {
  const user = await getCurrentUser();
  if (!user) return jsonError("Giriş gerekli", 401);
  const check = await trialEligibility(user);
  if (!check.ok) return jsonError(check.reason, 409);
  const sub = await startTrial(user);
  await audit({ actorId: user.id, action: "trial.start", entity: "subscription", entityId: sub.id });
  return Response.json({ ok: true, endsAt: sub.endsAt });
}
