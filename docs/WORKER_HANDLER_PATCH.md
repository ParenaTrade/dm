# FAZ 2 — Worker `sync.metrics` handler yaması

`scripts/automation-worker.ts` (veya FAZ 1 worker) içinde `case "sync.metrics":` bloğunu güncelleyin:

```ts
case "sync.metrics": {
  const { runSyncMetricsJob } = await import("../lib/automation/jobs/sync-metrics");
  const result = await runSyncMetricsJob({
    businessId: (job.business_id as string) ?? (job.payload?.businessId as string) ?? null,
    orderId: (job.payload?.orderId as string) ?? null,
  });
  await completeJob({
    jobId: job.job_id,
    workerId: WORKER_ID,
    result: { ...result, durationMs: Date.now() - started },
  });
  break;
}
```

FAZ 1 iskeletindeki "FAZ1 skeleton — metrics pipeline FAZ2" notu böylece gerçek hesaplamaya bağlanır.
Migration `business_metric_snapshots` yoksa handler yine `ok: true, persisted: false` döner; iş akışı kırılmaz.
