# FAZ 2 — Business Memory Paketi

Mevcut `dm-main` projesine **eklenen** dosyalar. Mevcut dosyalar yalnızca dokümante yamalarla güncellenir.

## Kopyalama

```bash
cp -R faz2/lib/business-memory <proje>/lib/
mkdir -p <proje>/lib/automation/jobs
cp faz2/lib/automation/jobs/sync-metrics.ts <proje>/lib/automation/jobs/
cp faz2/supabase/migrations/20270102000002_business_memory.sql <proje>/supabase/migrations/
```

Sonra:

1. Migration’ı Supabase’de çalıştır (onaylı)
2. `docs/AI_ROUTE_PATCH.md` → `app/api/ai/route.ts`
3. `docs/WORKER_HANDLER_PATCH.md` → worker

Detay: `docs/FAZ2_REPORT.md`
