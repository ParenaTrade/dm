/**
 * FAZ 2 — sync.metrics job handler.
 * Siparişlerden günlük metrik snapshot yazar (service role).
 */
import "server-only";
import { serviceDb } from "@/lib/serviceDb";
import {
  computeBusinessMemory,
  mapOrdersFromBusinessData,
} from "@/lib/business-memory";

function todayDateString(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

export async function runSyncMetricsJob(payload: {
  businessId?: string | null;
  orderId?: string | null;
}): Promise<Record<string, unknown>> {
  const businessId = payload.businessId;
  if (!businessId) {
    return { ok: false, error: "businessId missing" };
  }

  const db = serviceDb();
  const { data: orderRows, error } = await db
    .from("orders")
    .select(
      "id, status, total_cents, subtotal_cents, customer_id, customer_phone, source, delivery_type, created_at, items"
    )
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) {
    throw new Error(`orders fetch: ${error.message}`);
  }

  const orders = mapOrdersFromBusinessData((orderRows ?? []) as Record<string, unknown>[]);
  const memory = computeBusinessMemory({
    businessId,
    orders,
    windowDays: 30,
  });

  const snapshotDate = todayDateString();
  const row = {
    business_id: businessId,
    snapshot_date: snapshotDate,
    window_days: 1,
    revenue_cents: memory.revenueTodayCents.value ?? 0,
    order_count: memory.ordersToday.value ?? 0,
    avg_basket_cents:
      (memory.ordersToday.value ?? 0) > 0 && (memory.revenueTodayCents.value ?? 0) > 0
        ? Math.round((memory.revenueTodayCents.value as number) / (memory.ordersToday.value as number))
        : null,
    unique_customers: memory.uniqueCustomers.value ?? 0,
    new_customers: memory.newCustomers.value ?? 0,
    repeat_customers: memory.repeatCustomers.value ?? 0,
    completed_orders: memory.completedOrderCount.value ?? 0,
    source: "orders",
    payload: {
      orderId: payload.orderId ?? null,
      revenue7d: memory.revenue7dCents.value,
      revenue30d: memory.revenue30dCents.value,
      orders7d: memory.orders7d.value,
      orders30d: memory.orders30d.value,
      topProducts: memory.topProducts.slice(0, 5),
      netProfit: null,
      netProfitNote: memory.netProfitCents.note,
    },
    computed_at: new Date().toISOString(),
  };

  // Tablo yoksa (migration henüz yok) sessizce compute sonucunu döndür.
  const { error: upErr } = await db.from("business_metric_snapshots").upsert(row, {
    onConflict: "business_id,snapshot_date,window_days",
  });

  if (upErr) {
    return {
      ok: true,
      persisted: false,
      reason: upErr.message,
      metrics: {
        revenueTodayCents: memory.revenueTodayCents.value,
        ordersToday: memory.ordersToday.value,
        revenue30dCents: memory.revenue30dCents.value,
      },
    };
  }

  return {
    ok: true,
    persisted: true,
    snapshotDate,
    metrics: {
      revenueTodayCents: memory.revenueTodayCents.value,
      ordersToday: memory.ordersToday.value,
      revenue30dCents: memory.revenue30dCents.value,
      avgBasketCents: memory.avgBasketCents.value,
    },
  };
}
