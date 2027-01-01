# FAZ 3 — Google & Meta Integrations

```bash
cp -R faz3/lib/integrations <proje>/lib/
cp -R faz3/app/api/integrations <proje>/app/api/
cp faz3/supabase/migrations/20270102000003_integration_connections.sql <proje>/supabase/migrations/
```

Env (örnek):
```
META_APP_ID=
META_APP_SECRET=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
INTEGRATION_TOKEN_SECRET=  # ≥16 karakter
NEXT_PUBLIC_APP_URL=https://your-domain
```

Detay: `docs/FAZ3_REPORT.md`
