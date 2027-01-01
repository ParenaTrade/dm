# DATABASE_SCHEMA_AUDIT.md — DampingVar FAZ 0

**Kaynak:** `supabase/migrations/*.sql` (salt okunur tarama)  
**Not:** Canlı veritabanına bağlanılmadı. Şema, migration dosyalarından çıkarılmıştır. Eksik veya canlıda farklı kolonlar olabilir; üretimde `00_durum_kontrol_salt_okunur.sql` ve canlı şema doğrulaması önerilir.

---

## 1. Çekirdek Tablolar (Doğrulanmış)

### Kimlik & Yetki
| Tablo | Anahtar alanlar | İlişki |
|-------|-----------------|--------|
| `profiles` | id (= auth.users), role (customer/business/admin), referral_code, lang, currency | auth.users |
| `business_staff` | user_id, business_id, role (owner/manager/cashier), active | profiles, businesses |
| `business_requests` | İşletme açma talepleri | — |

### İşletme
| Tablo | Anahtar alanlar |
|-------|-----------------|
| `businesses` | id, slug, name, category, sector_key, district, city, quarter, neighborhood, address, lat/lng, delivery_radius_km, phone, whatsapp, website, instagram, description, story, plan_code, rating, review_count, mode_gel_al / mode_paket_servis / mode_rezerve, accepting_orders, order_autoprint, kdv_rate, kdv_rate_source, kdv_verified_at, kdv_needs_review |
| `business_hours` | business_id, gün/saat |
| `business_media` | medya |
| `business_services` | hizmetler |

### Ürün & Kampanya
| Tablo | Anahtar alanlar |
|-------|-----------------|
| `products` | business_id, name, price_cents, delivery_price_cents, discount_price_cents, kdv, options, menu categories (son migration) |
| `campaigns` | business_id, code, title, type (PERCENT/FIXED/…), discount_*, status (DRAFT/PUBLISHED/PAUSED/ENDED), moderation_status, service_mode / service_modes, starts_at/ends_at, views/clicks/redemptions, slug |
| `qr_codes` | code, business_id, campaign_id, customer_id, status |
| `campaign_usages` | kullanım kayıtları |
| `saved_campaigns` | müşteri kaydetme |
| `followed_businesses` | takip |

### Sipariş
| Tablo | Anahtar alanlar |
|-------|-----------------|
| `orders` | business_id, customer_id, customer_name/phone, address, items **jsonb**, total_cents, payment_method (CASH_DOOR/CARD_DOOR), source (VOICE/WEB), status (NEW→COMPLETED/…), delivery_type (GEL_AL/PAKET_SERVIS), created_at/updated_at |
| `order_credit_ledger` | sipariş kotası / kredi |

**Kritik gözlem:** Ayrı `order_details` / `order_items` tablosu **yok**. Kalemler `orders.items` JSON içinde. AI ve raporlama için zayıf nokta.

### AI & Pazarlama
| Tablo | Amaç |
|-------|------|
| `marketing_plans` + `marketing_plan_days` | Plan |
| `ai_contents` | Üretilen içerik |
| `video_assets` | Video |
| `ad_campaigns` | Reklam talepleri / brief (platform bağlantısı yok) |
| `ai_settings` | AI ayarları |
| `growth_recommendations` | Büyüme önerileri (PROPOSED → karar) |
| `llm_providers` | provider, model, api_key_enc, enabled |

### CRM / Lead / Broadcast
| Tablo | Amaç |
|-------|------|
| `leads` | business_id, kind (soru/teklif/talep/randevu), status, messages jsonb, email/phone, marketing_consent, followed_up_at |
| `broadcasts` | Kampanya mesajları |
| `broadcast_sends` | Gönderim kaydı (idempotency için) |

### Analytics & Audit
| Tablo | Amaç |
|-------|------|
| `analytics_events` | business_id, campaign_id, user_id, kind, meta jsonb, created_at |
| `audit_logs` | actor, action, entity, meta |
| `notifications` | Bildirimler |
| `reviews` | Yorumlar (dış senkron yok) |
| `fraud_reviews` | Sahte yorum |

### Billing / Affiliate / Diğer
- `packages`, `invoices`, `invoice_items`, `service_fee_rules`
- `affiliate_networks`, `affiliate_offers`, `affiliate_clicks`, `affiliate_conversions` (+ secrets)
- `import_candidates`, plan_requests, topup, site_media, supply showcase, KDV sektör, delete_business, vb.

---

## 2. İlişki Özeti (Mantıksal)

```
auth.users 1—1 profiles
profiles 1—* business_staff *—1 businesses
businesses 1—* products | campaigns | orders | leads | analytics_events | reviews | ...
campaigns 1—* qr_codes | campaign_usages
orders.items → JSON (ürün snapshot)
leads → messages JSON konuşma geçmişi
```

RLS: Çoğu tabloda `enable row level security` + business_id / auth.uid() / is_admin() / staff politikaları mevcut (faz5_rls_policies ve sonraki migration’lar).

---

## 3. Yeni Otomasyon için Gerekli Tablolar (Öneri — henüz oluşturulmadı)

Aşağıdakiler **mevcut şemaya ek migration** olarak tasarlanmalı; mevcut kolonlar yeniden adlandırılmamalı.

### Olay & Görev Çekirdeği
```sql
-- Örnek isimler (onay sonrası kesinleştirilecek)
automation_events (
  event_id uuid PK,
  business_id uuid FK,
  event_type text,          -- business.created, order.completed, review.negative_detected, ...
  source text,
  payload jsonb,
  occurred_at, received_at,
  status text,              -- received | processing | processed | failed
  correlation_id, idempotency_key
)

automation_jobs (
  job_id uuid PK,
  business_id uuid,
  event_id uuid null,
  job_type text,
  priority int,
  status text,              -- PENDING | PROCESSING | COMPLETED | RETRY | FAILED | MANUAL_REVIEW | CANCELLED
  attempts int,
  max_attempts int,
  next_run_at,
  locked_by, locked_at,     -- worker heartbeat
  payload jsonb,
  result jsonb,
  error_code, error_message,
  idempotency_key unique,
  created_at, updated_at
)

automation_job_history / dead_letter
```

### Entegrasyon & Token
```sql
integration_connections (
  id, business_id, provider,  -- google_ads | meta_ads | instagram | gbp | ...
  account_id, account_name,
  scopes, status,
  -- tokenlar ayrı şifreli tabloda veya vault
  connected_at, last_sync_at, last_error
)

integration_tokens (encrypted server-side only)
```

### Onay & AI
```sql
automation_approvals (
  id, business_id, job_id, level (1|2|3),
  action_type, draft_payload,
  status (pending|approved|rejected|expired),
  requested_by, decided_by, decided_at, note
)

ai_call_logs (
  id, business_id, model, task, tokens_in/out, cost, duration_ms, success, error
)
```

### Diğer
- `competitor_profiles` + `competitor_observations` (kaynak + checked_at)
- `review_inbox` (dış yorum senkron + sınıflandırma)
- `automation_worker_heartbeats`

---

## 4. Mevcut Şema ile Uyumluluk Notları

- **business_id izolasyonu** zaten yaygın; yeni tablolarda da zorunlu.
- **Parasal değerler** integer cent; tutarlı kalınmalı.
- **Durum metinleri** büyük harf (DRAFT, PUBLISHED, NEW, …); roller küçük harf.
- **jsonb** kullanımı (items, messages, meta) esneklik sağlıyor ama raporlama zorlaştırıyor. Yeni kritik ilişkiler için normalize tablo tercih edilmeli.
- Migration’lar tarih damgalı ve büyük ölçüde idempotent (`if not exists`, `add column if not exists`).

---

## 5. Okuma-Only Kontrol Önerisi (Üretimde)

Canlıda çalıştırılacak (şimdilik çalıştırılmadı):

```sql
-- 00_durum_kontrol_salt_okunur.sql benzeri
select table_name from information_schema.tables where table_schema = 'public' order by 1;
-- orders, products, campaigns, leads, analytics_events, growth_recommendations, llm_providers, ...
```

**FAZ 0 şema envanteri tamam.** Yeni tablolar için migration taslakları FAZ 1’de, yönetici onayı sonrası hazırlanacak.
