# IMPLEMENTATION_ROADMAP.md — DampingVar FAZ 0 → Sonraki Fazlar

**Kural:** Bir faz tamamlanıp doğrulanmadan sonraki fazın üretim özellikleri açılmaz.  
**Mod:** Incremental, non-destructive, production-oriented.

---

## FAZ 0 — Teknik Envanter (BU RAPOR)
- [x] Kaynak kod incelemesi
- [x] PROJECT_AUDIT, DATABASE_SCHEMA_AUDIT, API_DEPENDENCY_MAP, AUTOMATION_ARCHITECTURE, REGRESSION_TEST_PLAN, IMPLEMENTATION_ROADMAP
- [x] Hiçbir dosya değişmedi / migration çalıştırılmadı
- **Durum:** Tamamlandı. Yönetici onayı bekleniyor.

---

## FAZ 1 — Automation Core (Öncelik)
**Hedef:** Mevcut sistemi bozmadan event + job kuyruğu + minimal worker iskeleti.

1. Migration taslağı: `automation_events`, `automation_jobs`, `automation_job_history` (veya eşdeğeri)
2. `lib/automation/core` — event emit, job enqueue, claim, status machine, idempotency
3. Yeni API: events ingest + job status (mevcut `/api/automation` korunur)
4. Worker iskeleti (ayrı process): claim → no-op handler → COMPLETED / RETRY
5. Heartbeat + basit recovery
6. Unit test: state transitions, duplicate idempotency_key
7. Regresyon: R1–R10

**Çıkış kriteri:** Event yazılıyor, job claim edilebiliyor, worker heartbeat görünüyor. Gerçek iş handler’ları henüz yok.

---

## FAZ 2 — Merkezi Veri & İşletme Hafızası
- Snapshot’ı gerçek orders / analytics_events ile besle (`revenueCents` vb. 0 olmasın)
- Metrik tanımları: kaynak + last_updated
- AI Decision Engine için okuma katmanı (yazma yok)
- DEMO etiketi zorunluluğu

---

## FAZ 3 — Google & Meta Hesap Bağlantıları
- OAuth akışları (işletme kendi hesabını bağlar)
- Token’lar şifreli server-side
- Bağlantı yoksa UI: **NOT CONFIGURED**
- Sync job’ları (FAZ 1 kuyruğuna)

---

## FAZ 4 — AI Business Intelligence
- Uzman modüller (BI, Marketing, CRM, Ads, SEO, Competitor, Financial, Ops, Voice Admin)
- Merkezi karar birleştirici
- Senaryo motoru (beklenen ciro, risk, güven, varsayımlar)
- Gerçek veri yoksa kesin sonuç sunulmaz

---

## FAZ 5 — Pazarlama Otomasyonu
- Mevcut panel formları kullanılır
- Instagram / Meta Ads / Google Ads / SEO taslak + onaylı yayın
- Yayın sonucu gerçek platform ID ile kaydedilir

---

## FAZ 6 — Yorum & İtibar
- Google / izinli Meta yorum senkron
- Sınıflandırma + öncelik + uyarı + yanıt taslağı + onay + gönderim doğrulama

---

## FAZ 7 — Rakip Takip
- İşletme tanımlı rakipler
- Hukuka uygun kaynaklar + checked_at
- Alternatif kampanya senaryosu → mevcut kampanya sistemine

---

## FAZ 8 — 7/24 Yönetici Sesli Asistan
- Sipariş asistanından **ayrı** yetki ve akış
- Onay kaydı + kimlik doğrulama (ses tek başına yeterli değil)
- Bildirim / VoIP alternatifleri

---

## FAZ 9 — Worker & Recovery (olgunlaştırma)
- Retry politikası, DLQ, timeout, çift işlem koruması
- API kota / token expire / ağ kesintisi senaryoları
- Geri alınamaz işlemlerde otomatik tekrar yok

---

## FAZ 10 — Yönetim Paneli Entegrasyonu
- Mevcut Admin + İşletme paneli tasarım dili korunarak
- AI Yönetim Merkezi + işletme AI paneli
- Yalnız kendi verisi

---

## FAZ 11 — Güvenlik & Yetki
- LEVEL 1/2/3 merkezi
- Audit log tüm kritik aksiyonlar
- Webhook imza, secret client’ta yok

---

## FAZ 12 — AI Model & Maliyet
- Mevcut Gemini / llm_providers kullanılır
- Görev bazlı model seçimi, token/maliyet log
- AI down olsa bile sipariş/panel çalışır

---

## FAZ 13 — Test & Kabul
- Master prompt’taki 6 zorunlu senaryo uçtan uca
- Regresyon suite yeşil
- Gerçek platform doğrulaması olmayan iş “tamamlandı” sayılmaz

---

## Deployment (genel)
- Vercel: mevcut web/API
- Worker: ayrı continuous Node
- Secret isimleri mevcut env ile çakışmayacak şekilde
- Migration’lar yönetici onayı ile uygulanır

---

## Anında Yapılmayacaklar
- Frontend tasarım/menü silme veya yeniden yazma
- Mevcut API path/isim değiştirme
- Mevcut tablo/kolon silme veya rename
- RLS kapatma
- Auth sistemi değiştirme
- Sahte başarı / sahte metrik
- Üretim DB’ye otomatik migration

---

**Sonraki adım:** Bu FAZ 0 paketinin yönetici tarafından onaylanması. Onay sonrası FAZ 1 migration taslağı + `lib/automation` iskeleti sunulacak (yine production’a yazmadan review için).
