# FAZ 6 — Reputation

```bash
cp -R lib/reputation <proje>/lib/
cp lib/automation/jobs/review-handlers.ts <proje>/lib/automation/jobs/
cp -R app/api/reputation <proje>/app/api/
cp supabase/migrations/20270102000006_reputation.sql <proje>/supabase/migrations/
```

Migration sonrası test:
```http
POST /api/reputation/ingest
{ "rating": 1, "comment": "Kurye çok geç geldi, ürün soğuktu", "authorName": "Test" }
```
