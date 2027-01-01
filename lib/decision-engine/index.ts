export type {
  DecisionEngineInput,
  DecisionQuestion,
  DecisionRequest,
  DecisionResponse,
  DecisionScenario,
  ExpertFinding,
  ExpertId,
  ScenarioEstimate,
} from "@/lib/decision-engine/types";

export { runDecisionEngine } from "@/lib/decision-engine/engine";
export { buildScenarios, pickRecommended } from "@/lib/decision-engine/scenarios";
