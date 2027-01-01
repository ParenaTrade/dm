/**
 * FAZ 5 — Plan saklama (service role).
 */
import "server-only";
import { serviceDb } from "@/lib/serviceDb";
import type { MarketingPlan, MarketingPlanItem } from "@/lib/marketing-automation/types";

export async function savePlan(plan: MarketingPlan, createdBy?: string | null): Promise<string | null> {
  try {
    const db = serviceDb();
    const { data, error } = await db
      .from("marketing_automation_plans")
      .insert({
        id: plan.planId,
        business_id: plan.businessId,
        goal: plan.goal,
        mode: plan.mode,
        status: "draft",
        items: plan.items,
        sources: plan.sources,
        limitations: plan.limitations,
        created_by: createdBy ?? null,
      })
      .select("id")
      .maybeSingle();
    if (error) {
      console.debug("[marketing] savePlan:", error.message);
      return null;
    }
    return data?.id ? String(data.id) : plan.planId;
  } catch (e) {
    console.debug("[marketing] savePlan fail", e);
    return null;
  }
}

export async function getPlan(planId: string, businessId: string): Promise<MarketingPlan | null> {
  const db = serviceDb();
  const { data, error } = await db
    .from("marketing_automation_plans")
    .select("*")
    .eq("id", planId)
    .eq("business_id", businessId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    planId: String(data.id),
    businessId: String(data.business_id),
    goal: String(data.goal ?? ""),
    mode: data.mode === "auto_if_approved_setting" ? "auto_if_approved_setting" : "manual_approval",
    items: (data.items as MarketingPlanItem[]) ?? [],
    createdAt: String(data.created_at),
    sources: (data.sources as string[]) ?? [],
    limitations: (data.limitations as string[]) ?? [],
  };
}

export async function updatePlanItems(
  planId: string,
  businessId: string,
  items: MarketingPlanItem[],
  status?: string
): Promise<boolean> {
  const db = serviceDb();
  const patch: Record<string, unknown> = {
    items,
    updated_at: new Date().toISOString(),
  };
  if (status) patch.status = status;
  const { error } = await db
    .from("marketing_automation_plans")
    .update(patch)
    .eq("id", planId)
    .eq("business_id", businessId);
  return !error;
}

export async function listRecentPlans(businessId: string, limit = 10) {
  const db = serviceDb();
  const { data } = await db
    .from("marketing_automation_plans")
    .select("id, goal, status, mode, created_at, limitations")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(limit);
  return data ?? [];
}
