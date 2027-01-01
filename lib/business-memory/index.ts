/**
 * FAZ 2 — Business Memory public API.
 */
export type {
  AiStatsFromMemory,
  BusinessMemoryMetrics,
  MetricSource,
  MetricValue,
  OrderLite,
  ProductSaleAgg,
} from "@/lib/business-memory/types";

export {
  computeBusinessMemory,
  toAiStats,
  mapOrdersFromBusinessData,
} from "@/lib/business-memory/compute";

export type { ComputeInput } from "@/lib/business-memory/compute";
