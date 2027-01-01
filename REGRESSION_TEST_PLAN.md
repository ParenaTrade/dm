# REGRESSION_TEST_PLAN.md — DampingVar FAZ 0

**Amaç:** Yeni otomasyon katmanı eklendikçe mevcut çalışan özelliklerin bozulmadığını doğrulamak.

## 1. Zorunlu Regresyon Senaryoları (Master Prompt ile uyumlu)

### R1 — Üyelik & Giriş
- [ ] `/kayit` ile yeni müşteri
- [ ] `/giris` e-posta/şifre veya mevcut Auth akışı
- [ ] `/auth/callback` çalışır
- [ ] Middleware korumalı rotaları doğru yönlendirir
- [ ] Profil oluşturma (profiles)

### R2 — İşletme Paneli
- [ ] `/panel` açılır (business staff)
- [ ] Profil güncelleme
- [ ] Medya / kapak
- [ ] Sipariş modları (gel-al / paket / rezerve) ve accepting_orders
- [ ] Saatler

### R3 — Ürün & Kampanya
- [ ] Ürün ekleme/güncelleme (çift fiyat)
- [ ] Kampanya oluşturma (DRAFT → PUBLISHED)
- [ ] QR üretimi ve kullanım
- [ ] Kampanya sayaçları

### R4 — Sipariş
- [ ] Web menü siparişi (`/api/orders`) → orders kaydı, status NEW
- [ ] Sesli asistan siparişi (`/api/voice`) → source=VOICE
- [ ] İşletme panelinde sipariş listesi ve status geçişleri
- [ ] Kota / order_credit_ledger (varsa)

### R5 — Müşteri Deneyimi
- [ ] İşletme vitrini `/isletme/[slug]`
- [ ] Kampanya sayfası
- [ ] QR sayfası
- [ ] `/siparislerim`

### R6 — Admin
- [ ] `/admin` erişimi (admin role)
- [ ] İşletme onay / import / affiliate / billing ekranları

### R7 — Mevcut AI
- [ ] `/api/ai` action=growth → öneri üretir (veya unique engeliyle 0)
- [ ] action=analyse / report
- [ ] LLM yoksa şablon motoru devreye girer

### R8 — Mevcut Otomasyon & Assistant
- [ ] `GET /api/automation` CRON_SECRET ile 200 + followUps/campaigns
- [ ] Secret yoksa 401
- [ ] `/api/assistant` lead oluşturur / yanıt döner
- [ ] Rate limit (saatlik 60) çalışır

### R9 — Affiliate & Billing (varsa test script’leri)
- [ ] `npx tsx scripts/affiliate-selftest.ts`
- [ ] `npx tsx scripts/billing-selftest.ts`

### R10 — İşletme İzolasyonu
- [ ] İşletme A staff’ı İşletme B verisini API ile çekemez (403 / boş)
- [ ] RLS politikaları aktif

---

## 2. Yeni Özellikler Eklendikçe Eklenecek Testler

| Master senaryo | Test tipi |
|----------------|-----------|
| Sipariş → ciro metriği → AI event | E2E |
| Olumsuz yorum → uyarı → onay → gönderim | E2E + integration |
| Google hesabı bağlama → veri eşleme → senaryo | Integration (mock/NOT CONFIGURED) |
| Worker API hatası → retry → recovery | Unit + integration |
| A/B izolasyonu worker job’larında | Integration |

## 3. Test Altyapısı Durumu

- **Mevcut:** Sınırlı selftest script’leri; jest/vitest/playwright suite **yok**.
- **Öneri (FAZ 1 sonrası):**
  - Unit: job state machine, idempotency key, event schema
  - Integration: Supabase test project veya local
  - E2E: Playwright (panel + sipariş + AI)
  - CI: typecheck + lint + unit (mevcut `npm run typecheck` / `lint` korunur)

## 4. “No Fake Success” Kuralı

- Gerçek API anahtarı / OAuth yoksa test sonucu **NOT CONFIGURED** veya skip.
- Sahte ciro / sahte reklam metrikleri assert edilmez.
- DEMO veri açıkça etiketlenir.
