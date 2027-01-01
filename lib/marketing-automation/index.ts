export type {
  MarketingPlan,
  MarketingPlanItem,
  MarketingPlanStatus,
  PublishChannel,
  PublishMode,
  PublishAttemptResult,
  ApproveInput,
} from "@/lib/marketing-automation/types";

export { buildMarketingAutomationPlan } from "@/lib/marketing-automation/plan";
export { attemptPublish } from "@/lib/marketing-automation/publish";
export { savePlan, getPlan, updatePlanItems, listRecentPlans } from "@/lib/marketing-automation/store";
