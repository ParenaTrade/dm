# FAZ 1 — Automation Core Paketi

Bu klasör, mevcut `dm-main` projesine **üzerine kopyalanacak** dosyaları içerir.

## Kopyalama

Proje kökünde:

```bash
# Migration
cp faz1/supabase/migrations/20270102000001_automation_core.sql \
   <proje>/supabase/migrations/

# Library
cp -R faz1/lib/automation <proje>/lib/

# API (mevcut /api/automation/route.ts'ye dokunmaz)
mkdir -p <proje>/app/api/automation/jobs
cp faz1/app/api/automation/jobs/route.ts <proje>/app/api/automation/jobs/

# Worker iskeleti
cp faz1/scripts/automation-worker.ts <proje>/scripts/
```

Ardından:

1. Supabase’de migration’ı çalıştır (yönetici onayı).
2. `docs/ORDER_SUBMIT_PATCH.md` içindeki yamayı `lib/order-submit.ts` dosyasına uygula.
3. Env: `AUTOMATION_WORKER_SECRET`
4. Worker: `npx tsx scripts/automation-worker.ts`

Detay: `docs/FAZ1_REPORT.md`
