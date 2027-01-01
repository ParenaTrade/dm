# API_DEPENDENCY_MAP.md — DampingVar FAZ 0

## 1. Mevcut API Route Haritası

```
/app/api/
├── account/route.ts
├── admin/
│   ├── route.ts
│   ├── business/route.ts
│   └── import/route.ts
├── affiliate/
│   ├── route.ts
│   └── postback/route.ts
├── ai/route.ts                 ★ AI Pazarlama + Growth
├── assistant/route.ts          ★ Canlı destek / leads
├── auth/route.ts
├── automation/route.ts         ★ Mevcut cron otomasyonu (dar)
├── business/route.ts           ★ İşletme paneli aksiyonları
├── campaigns/route.ts
├── events/route.ts
├── health/route.ts
├── locale/route.ts
├── order-menu/route.ts
├── orders/route.ts             ★ Web sipariş
├── qr/route.ts
└── voice/
    ├── route.ts                ★ Sesli sipariş
    └── match/route.ts
```

## 2. Bağımlılık İlişkileri

### `/api/ai`
- **Auth:** `businessActorLite` + `staffCan`
- **Lib:** `lib/ai` (şablon motoru), `lib/growth`, `lib/queries.getBusinessData`, `lib/data/supabase-actions` (growthInsertRec, growthAnswer, aiInsert*, bizNotify, …)
- **DB:** businesses, products, services, campaigns, ads, contents, growth_recommendations, ai_settings, notifications, audit_logs
- **Dış:** Opsiyonel LLM (`lib/llm` → Gemini/Claude/OpenAI/OpenRouter) via `llm_providers`

### `/api/automation`
- **Auth:** `Authorization: Bearer CRON_SECRET`
- **Lib:** `serviceDb`, `lib/send`
- **DB:** leads, broadcasts, broadcast_sends, businesses
- **Dış:** E-posta / WhatsApp (RESEND_*, WHATSAPP_* env)

### `/api/assistant`
- **Auth:** Yok (public lead formu); rate limit işletme bazlı
- **Lib:** `serviceDb`, `lib/llm` (decryptKey + generate)
- **DB:** businesses, leads, llm_providers

### `/api/orders` + `/api/voice`
- **Lib:** `lib/order-submit`, `lib/order-price`, `lib/voice`, `lib/product-match`
- **DB:** orders, products, campaigns, businesses, order_credit_ledger

### `/api/business` + `/api/campaigns`
- **Auth:** businessActorLite + staffCan (rol bazlı write izinleri)
- **Lib:** supabase-actions (businessAction, campaignUpsert, …)

### Ortak Altyapı
| Modül | Kullananlar |
|-------|-------------|
| `lib/supabase/env.ts` | Tüm Supabase client’lar |
| `lib/serviceDb.ts` | automation, assistant, admin bazı yollar |
| `lib/authz.ts` + `auth-actions` + `roles` | Panel ve AI route’ları |
| `lib/queries.ts` | AI snapshot |
| `middleware.ts` | Oturum + rota kararı (API’ye dokunmaz) |

## 3. Ortam Değişkenleri (Koddan görülen)

| Değişken | Kullanım |
|----------|----------|
| `NEXT_PUBLIC_SUPABASE_URL` | Client + server |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client + server |
| `SUPABASE_SERVICE_ROLE_KEY` | serviceDb |
| `CRON_SECRET` | /api/automation |
| `LLM_KEY_SECRET` | llm key decrypt |
| `RESEND_API_KEY`, `MAIL_FROM` | send |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_TEMPLATE`, `WHATSAPP_API_VERSION` | send |
| `MAIN_HOSTS` | middleware domain rewrite |
| (Gelecek) `META_*`, `GOOGLE_*`, `AUTOMATION_WORKER_SECRET`, `GEMINI_API_KEY` | Henüz kodda yok veya llm_providers üzerinden |

**Not:** Gemini anahtarı şu an `llm_providers` tablosunda şifreli tutuluyor; env `GEMINI_API_KEY` zorunlu değil.

## 4. Yeni Otomasyon için API Ekleme Stratejisi

- Mevcut `/api/automation` **korunur** (cron follow-up devam eder).
- Yeni route’lar önerisi (mevcut isimleri bozmadan):
  - `/api/automation/events` — olay alımı
  - `/api/automation/jobs` — durum sorgulama / manuel retry
  - `/api/automation/approvals` — onay akışı
  - `/api/integrations/google/*`
  - `/api/integrations/meta/*`
  - `/api/worker/heartbeat` (worker ↔ API güvenli kanal)
- Worker, Vercel API’ye `AUTOMATION_WORKER_SECRET` ile kimlik doğrular; service role’ü yalnızca worker process içinde kullanır.

## 5. Çağrı Zinciri Örnekleri (Mevcut)

**Sipariş (WEB):**
```
Client → POST /api/orders → placeOrder → orders insert → (şu an event yok)
```

**AI Growth:**
```
Panel → POST /api/ai {action: growth} → getBusinessData → growthAnalyse → growthInsertRec → bizNotify
```

**Cron:**
```
Scheduler → GET /api/automation (Bearer CRON_SECRET) → leads follow-up + broadcast_sends
```

**Eksik halka:** order.created / revenue.updated / review.received gibi olayların merkezi yayınlanması yok.
