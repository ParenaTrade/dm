# FAZ 4 — Decision Engine

```bash
cp -R lib/decision-engine <proje>/lib/
mkdir -p <proje>/app/api/ai/decision
cp app/api/ai/decision/route.ts <proje>/app/api/ai/decision/
```

Öneri: FAZ 2 (`business-memory`) önce yüklü olsun.

Test:
```http
POST /api/ai/decision
{ "question": "overview", "windowDays": 30 }
```

Detay: `docs/FAZ4_REPORT.md`
