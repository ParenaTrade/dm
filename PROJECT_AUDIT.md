# PROJECT_AUDIT.md — DampingVar FAZ 0 Teknik Envanter

**Tarih:** 2027-01-01  
**Kaynak:** dm-main repository (ZIP envanteri)  
**Kapsam:** Salt okunur analiz. Hiçbir dosya değiştirilmedi, hiçbir migration çalıştırılmadı, üretim veritabanına dokunulmadı.

---

## 1. Mevcut Sistem Mimarisi

### Teknoloji Yığını
| Katman | Teknoloji | Sürüm / Not |
|--------|-----------|-------------|
| Framework | Next.js App Router | 15.1.12 |
| UI | React | 19.2.6 |
| Styling | Tailwind CSS | 4.1.17 |
| Auth & DB | Supabase (SSR + JS client) | @supabase/ssr 0.12.7, @supabase/supabase-js 2.118.0 |
| Hosting | Vercel (çıkarılan .vercelignore + middleware host rewrite) | Mevcut yapı korunmalı |
| AI | Yerel şablon motoru + opsiyonel LLM (Gemini / Claude / OpenAI / OpenRouter) | `lib/ai.ts`, `lib/llm.ts`, `lib/aiGemini.ts` |
| Diğer | cheerio, lucide-react | HTML import, ikonlar |

**Önemli gözlem:** Projede **harici sürekli çalışan worker (Node.js process) yoktur**. Otomasyon, Vercel üzerinde `GET /api/automation` + `CRON_SECRET` ile tetiklenen cron tarzı bir endpoint’tir. 7/24 bağımsız worker henüz yoktur.

### Dizin Yapısı (Özet)
```
dm-main/
├── app/                    # Next.js App Router
│   ├── api/                # Route handlers (account, admin, affiliate, ai, assistant,
│   │                       # auth, automation, business, campaigns, events, health,
│   │                       # locale, order-menu, orders, qr, voice)
│   ├── admin/              # Admin paneli
│   ├── panel/              # İşletme paneli (profil, site, talepler)
│   ├── isletme/[slug]/    # Müşteriye açık işletme vitrini
│   ├── kampanya/, firsat/, online-firsatlar/, ...
│   └── ... (giris, kayit, hesabim, qr, siparislerim, tedarik, videolar)
├── components/             # 35+ React bileşeni (AdminBilling, BusinessCard, Dash,
│                           # MenuCart, QrScanner, voice.tsx, admin.tsx, ...)
├── lib/                    # İş mantığı
│   ├── ai.ts / aiGemini.ts / llm.ts / aiQuota.ts
│   ├── data/ (supabase.ts, supabase-actions.ts, types.ts)
│   ├── supabase/ (client, server, env)
│   ├── auth*, authz, roles, session
│   ├── order-submit, order-price, orderQuota, voice, tts
│   ├── growth, growth-engine, campaign*, billing, kdv, ...
│   └── importers/
├── supabase/migrations/    # 40+ SQL migration (idempotent, tarih damgalı)
├── scripts/                # affiliate-selftest, billing-selftest
├── middleware.ts           # Oturum yenileme + rota koruması + domain rewrite
└── package.json
```

### Veri Akışı (Yüksek Seviye)
1. **Kimlik:** Supabase Auth → `profiles` (role: customer | business | admin) + `business_staff`.
2. **İşletme paneli:** `/panel` → `businessActorLite` + `staffCan` yetki kontrolü → `lib/data/supabase-actions`.
3. **Sipariş:** Web (`/api/orders`) veya Sesli (`/api/voice`) → `lib/order-submit` → `orders` tablosu (kapıda ödeme; DampingVar ödeme almaz).
4. **AI Pazarlama:** `/api/ai` → `lib/ai` (şablon) veya LLM → `growth_recommendations`, `ai_contents`, `marketing_plans`.
5. **Otomasyon (mevcut):** Cron → `/api/automation` (leads follow-up + broadcast gönderimi).
6. **Canlı destek / CRM:** `/api/assistant` + `leads` tablosu + LLM.

---

## 2. Mevcut Özellikler ve Çalışan Endpoint’ler

### API Route’ları (Doğrulanmış)
| Endpoint | Metot | Amaç | Durum notu |
|----------|-------|------|------------|
| `/api/ai` | POST/GET | AI pazarlama, growth önerileri, analiz, rapor | Çalışır; büyük ölçüde yerel şablon + opsiyonel LLM |
| `/api/automation` | GET | Cron: 24s lead follow-up + haftalık broadcast | Çalışır; CRON_SECRET zorunlu |
| `/api/assistant` | POST | Canlı destek / lead chatbot | Çalışır; llm_providers üzerinden |
| `/api/orders` | POST | Web menü siparişi | Çalışır (`placeOrder`) |
| `/api/voice` + `/api/voice/match` | — | Sesli sipariş asistanı | Çalışır; deterministik, LLM’siz |
| `/api/business` | POST | İşletme profil, medya, ayarlar, içerik kararı | Çalışır; staffCan korumalı |
| `/api/campaigns` | GET/POST/PUT | Kampanya CRUD + sayaç | Çalışır |
| `/api/admin`, `/api/admin/business`, `/api/admin/import` | — | Admin işlemleri | Mevcut |
| `/api/affiliate`, `/api/affiliate/postback` | — | Affiliate gerçek mod | Mevcut |
| `/api/account`, `/api/auth`, `/api/qr`, `/api/events`, `/api/health`, `/api/locale`, `/api/order-menu` | — | Destekleyici | Mevcut |

### İşlevsel Modüller (Koddan doğrulanan)
- **Kimlik & Yetki:** Supabase Auth + profiles + business_staff + RLS + middleware + staffCan.
- **İşletme yönetimi:** Profil, saatler, medya, sipariş modları (gel-al / paket / rezerve), KDV.
- **Ürün & Hizmet:** products, business_services, çift fiyat (iç + teslimat), menü kategorileri.
- **Kampanya & QR:** campaigns, qr_codes, campaign_usages, moderation.
- **Sipariş:** orders (VOICE/WEB), status akışı, order_credit_ledger (kota).
- **CRM / Lead:** leads (soru/teklif/talep/randevu), messages jsonb, marketing_consent, follow-up.
- **AI Pazarlama (yerel):** suggestCampaign, generateSocial, generateStory, generateVideoScript, generateAdVariants, analysePerformance, weeklyReport, growth_recommendations.
- **Growth asistanı:** Öneri üret → işletme Evet/Hayır → görev.
- **Affiliate:** Ağlar, fırsatlar, postback, komisyon.
- **Billing / Kota:** packages, invoices, order_credit_ledger, topup.
- **Import:** HTML/OSM/TGO importers + import_candidates.
- **Sesli sipariş asistanı:** Web Speech → deterministik niyet motoru (`lib/voice.ts`).
- **Analytics:** analytics_events (kind + meta jsonb).
- **Audit:** audit_logs.
- **Site / Domain:** panel/site, middleware host rewrite.

### Panel Yapısı
- **Admin:** `/admin`
- **İşletme:** `/panel` (profil, site, talepler + AI bölümü referansları)
- **Müşteri:** `/hesabim`, `/siparislerim`, işletme vitrinleri, kampanya sayfaları

---

## 3. Eksik Özellikler (Master Prompt’a göre)

Aşağıdakiler **kodda bulunamadı** veya yalnızca iskelet / kısmi:

| Alan | Durum |
|------|--------|
| Merkezi Event Bus / olay standardı | Yok |
| Görev kuyruğu (PENDING/PROCESSING/…, retry, DLQ, idempotency) | Yok |
| Bağımsız 7/24 Node.js Worker | Yok (sadece Vercel cron endpoint) |
| Google OAuth / Ads / Analytics / Search Console / Business Profile bağlantısı | Yok |
| Meta / Instagram / Facebook OAuth + Ads + yayınlama | Yok |
| Reklam performans senkronizasyonu ve bütçe yönetimi | Yok (ad_campaigns tablosu var, gerçek platform bağlantısı yok) |
| SEO otomasyonu (meta, schema, Search Console) | Yok |
| Rakip takip sistemi | Yok |
| Müşteri yorum toplama (Google/Meta) + sınıflandırma + onaylı yanıt zinciri | Kısmi: `reviews` tablosu var; dış kaynak toplama + AI sınıflandırma + platform yanıtı yok |
| Yönetici sesli asistanı (sipariş asistanından ayrı, onay akışlı) | Yok (sadece müşteri sipariş sesli asistanı var) |
| Merkezi AI Decision Engine + uzman modüller koordinasyonu | Yok (dağıtık AI çağrıları var) |
| Senaryo motoru (beklenen ciro/kâr/risk/güven) | Yok |
| AI maliyet / token / çağrı loglama (işletme bazlı detaylı) | Kısmi (aiQuota, llm_providers) |
| Recovery / heartbeat / dead-letter | Yok |
| Onay seviyeleri (LEVEL 1/2/3) merkezi motor | Yok (kampanya/içerik onayları dağınık) |

---

## 4. Hatalı veya Riskli Kodlar / Gözlemler

1. **Otomasyon dar kapsamlı:** `/api/automation` yalnızca leads follow-up + broadcast. Genel amaçlı job queue değil.
2. **AI revenueCents = 0:** `buildSnapshot` içinde `revenueCents: 0`, `avgBasketCents: 0`, `repeatRate: 0` hard-coded. Gerçek sipariş cirosu AI’ye bağlanmamış.
3. **Saat/gün histogramı sabit veya yarı-sabit:** Gerçek analytics_events’ten türetilmiyor.
4. **LLM anahtarları:** `llm_providers.api_key_enc` + `decryptKey` + `LLM_KEY_SECRET`. Şifreleme var; client’a sızma riski `env.ts` ile engellenmiş. İyi.
5. **Service role kullanımı:** `serviceDb()` birçok yerde (automation, assistant). RLS bypass; yetki kontrolleri kodda yapılmalı (yapılıyor).
6. **Cron güvenliği:** `Authorization: Bearer CRON_SECRET` — doğru. Secret yoksa 401.
7. **Idempotency:** Broadcast gönderiminde `broadcast_sends` unique ile kısmi koruma var; genel job idempotency yok.
8. **Sipariş items jsonb:** Ayrı `order_details` / `order_items` tablosu yok; items JSON içinde. Raporlama ve AI için zayıf.
9. **Yorum sistemi:** `reviews` tablosu mevcut; dış platform senkronu ve otomatik yanıt yok.
10. **Model adları:** Migration’da örnek modeller (`gemini-3.8-flash` vb.) var; API üzerinden dinamik kontrol önerilir (prompt kuralı).
11. **next.config.ts boş:** Ek güvenlik header / image domain / rewrites yok (middleware host rewrite kullanılıyor).
12. **Test kapsamı:** Yalnızca `scripts/affiliate-selftest.ts`, `billing-selftest.ts`. Unit/integration/e2e test suite yok.

---

## 5. Mevcut Dosyalara Dokunmadan Yapılabilecek Geliştirmeler

- Yeni `automation/` klasörü (core, events, jobs, workers, …) altında **bağımsız** modüller.
- Yeni Supabase migration dosyaları (yeni tablolar: events, jobs, approvals, connection_tokens, …).
- Yeni API route’ları: `/api/automation/events`, `/api/automation/jobs`, `/api/integrations/google`, `/api/integrations/meta` (mevcut route isimlerini bozmadan).
- Yeni lib modülleri: `lib/automation/*`, `lib/integrations/*`.
- Worker’ı **ayrı bir package/repo veya `workers/` klasörü** olarak geliştirip Vercel dışı (Railway/Fly/Render/VM) deploy.
- Mevcut `/api/ai` action’larına **yeni action** eklemek (geriye uyumlu).
- Mevcut panel menüsüne yeni sekmeler (tasarım sistemi korunarak).

---

## 6. Değiştirilmesi Gereken Dosyalar (İleride, onay sonrası)

| Dosya / Alan | Neden |
|--------------|-------|
| `lib/ai.ts` + `app/api/ai/route.ts` | Gerçek ciro/metrik bağlama, snapshot’ı zenginleştirme |
| `lib/data/types.ts` + `supabase-actions` | Yeni entity tipleri, action’lar |
| `app/panel/*` / bileşenler | AI Yönetim Merkezi, onay kuyrukları (mevcut tasarım diliyle) |
| `middleware.ts` | Gerekirse yeni korumalı path’ler |
| Yeni migration’lar | Events, jobs, tokens, audit genişletme |
| `package.json` | Worker bağımlılıkları (ayrı package önerilir) |

**Kural:** Mevcut endpoint isimleri, mevcut tablo/kolon isimleri, RLS politikaları, frontend tasarım ve menü yapısı **izinsiz değiştirilmeyecek**.

---

## 7. Güvenlik Riskleri (Mevcut)

| Risk | Seviye | Not |
|------|--------|-----|
| Service role’ün geniş kullanımı | Orta | Kodda yetki kontrolü var; worker eklendiğinde aynı disiplin zorunlu |
| LLM key şifreleme | Düşük (iyi) | encrypt/decrypt + server-only |
| CRON_SECRET | Düşük | Header kontrolü mevcut |
| Client’ta secret sızıntısı | Düşük | `env.ts` service_role/anon karışıklığını engelliyor |
| Lead / broadcast rate limit | Orta | Saatlik 60 lead, broadcast 50 limit var; daha sıkı kota gerekebilir |
| OAuth token saklama (gelecek) | — | Henüz yok; eklendiğinde encrypted server-side zorunlu |
| İşletme izolasyonu | İyi | RLS + business_id + staffCan |
| Audit log | Kısmi | `audit_logs` + `logAudit` çağrıları var; tüm kritik aksiyonlar kapsanmalı |

---

## 8. Özet Değerlendirme

DampingVar **güçlü bir işletme + kampanya + sipariş + yerel AI + sesli sipariş + lead CRM** temeline sahip.  
Master prompt’taki **merkezi otomasyon motoru, dış platform bağlantıları, 7/24 worker, olay kuyruğu, yönetici sesli asistanı, rakip/SEO/reklam otomasyonu** henüz yok.

**Strateji (onay sonrası):** Mevcut sistemi bozmadan, yeni `automation` çekirdeği + migration’lar + ayrı worker + entegrasyon adapter’ları ekle. Her faz bağımsız doğrulanabilir olsun.

**FAZ 0 tamamlandı. Üretim değişikliği yapılmadı. Yönetici onayı bekleniyor.**
