/**
 * FAZ 5 — Worker handler: marketing.publish
 */
import "server-only";
import { attemptPublish, getPlan, updatePlanItems } from "@/lib/marketing-automation";

export async function runMarketingPublishJob(payload: {
  planId?: string;
  itemId?: string;
  businessId?: string;
  approvedBy?: string;
}): Promise<Record<string, unknown>> {
  const { planId, itemId, businessId, approvedBy } = payload;
  if (!planId || !itemId || !businessId) {
    return { ok: false, error: "planId, itemId, businessId required" };
  }

  const plan = await getPlan(planId, businessId);
  if (!plan) return { ok: false, error: "plan not found" };

  const item = plan.items.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: "item not found" };

  const result = await attemptPublish({
    businessId,
    planId,
    item,
    approvedBy: approvedBy ?? null,
  });

  const items = plan.items.map((i) =>
    i.id === itemId
      ? {
          ...i,
          status: result.status,
          platformPostId: result.platformPostId ?? null,
          platformResult: result.platformResult ?? null,
          error: result.error ?? null,
        }
      : i
  );
  await updatePlanItems(planId, businessId, items);

  return { ok: result.ok, status: result.status, code: result.code, error: result.error };
}
