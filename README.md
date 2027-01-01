# FAZ 5 — Marketing Automation

```bash
cp -R lib/marketing-automation <proje>/lib/
cp lib/automation/jobs/marketing-publish.ts <proje>/lib/automation/jobs/
cp -R app/api/marketing <proje>/app/api/
cp supabase/migrations/20270102000005_marketing_publish.sql <proje>/supabase/migrations/
```

```http
POST /api/marketing/plan     { "goal": "yeni müşteri" }
POST /api/marketing/approve  { "planId": "...", "decision": "approve" }
POST /api/marketing/publish  { "planId": "...", "itemId": "..." }
GET  /api/marketing/status
```

Detay: `docs/FAZ5_REPORT.md`
