import { sql } from "drizzle-orm";
import { db } from "@/db";
import { engagementBatches, engagementStats } from "@/db/schema";
import { EMPTY_TOTALS, METRICS, type EngagementSnapshot, type Metric } from "@/lib/engagement-shared";

/** Veritabanındaki gerçek toplamlar. Satırı olmayan metrik null döner (uydurma değer yok). */
export async function getEngagement(): Promise<EngagementSnapshot> {
  const rows = await db.select().from(engagementStats);
  const totals = { ...EMPTY_TOTALS };
  let updated = 0;
  for (const row of rows) {
    if ((METRICS as readonly string[]).includes(row.metric)) {
      totals[row.metric as Metric] = Number(row.total);
      updated = Math.max(updated, row.updatedAt.getTime());
    }
  }
  return {
    available: METRICS.some((metric) => totals[metric] !== null),
    totals,
    updatedAt: updated ? new Date(updated).toISOString() : null,
  };
}

export type EngagementBatch = {
  batchId: string;
  source: string;
  delta: Partial<Record<Metric, number>>;
};

/**
 * Doğrulanmış bir kaynaktan gelen artışı toplama ekler. Aynı batchId ikinci kez gelirse
 * hiçbir şey yapmaz (applied=false) — ağ yeniden denemelerinde sayaç şişmez. Tek işlemde (transaction).
 */
export async function applyEngagementBatch(batch: EngagementBatch): Promise<{ applied: boolean }> {
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(engagementBatches)
      .values({
        batchId: batch.batchId,
        source: batch.source,
        likes: batch.delta.likes ?? 0,
        comments: batch.delta.comments ?? 0,
        followers: batch.delta.followers ?? 0,
      })
      .onConflictDoNothing()
      .returning({ id: engagementBatches.batchId });
    if (inserted.length === 0) return { applied: false };

    for (const metric of METRICS) {
      const amount = batch.delta[metric];
      if (amount === undefined) continue;
      await tx
        .insert(engagementStats)
        .values({ metric, total: amount, source: batch.source })
        .onConflictDoUpdate({
          target: engagementStats.metric,
          set: { total: sql`${engagementStats.total} + ${amount}`, source: batch.source, updatedAt: sql`now()` },
        });
    }
    return { applied: true };
  });
}
