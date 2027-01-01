# FAZ 1 Raporu — Automation Core

**Tarih:** 2027-01-02  
**Durum:** Kod ve migration **hazır** (üretim DB’sine uygulanmadı).  
**Mod:** Non-destructive · Review bekliyor.

---

## 1. Teslim Edilenler

| Bileşen | Yol | Açıklama |
|---------|-----|----------|
| Migration | `supabase/migrations/20270102000001_automation_core.sql` | events, jobs, history, heartbeats, claim RPC, RLS |
| Tipler | `lib/automation/types.ts` | Event / Job durumları ve girdiler |
| Emit | `lib/automation/events/emit.ts` | Idempotent olay yazımı |
| Enqueue | `lib/automation/jobs/enqueue.ts` | Görev kuyruğa ekleme |
| Lifecycle | `lib/automation/jobs/lifecycle.ts` | claim / complete / fail+backoff / heartbeat |
| Public API | `lib/automation/index.ts` | + `onOrderCreated` helper |
| Jobs API | `app/api/automation/jobs/route.ts` | Worker claim/complete/fail (yeni route) |
| Worker iskeleti | `scripts/automation-worker.ts` | Poll → claim → handle → complete/fail |
| Entegrasyon notu | `docs/ORDER_SUBMIT_PATCH.md` | order-submit’e 1 satırlık non-blocking ek |

**Mevcut korunanlar:**
- `/api/automation` (cron follow-up) **değiştirilmedi**
- `analytics_events` / `trackEvent` **ayrı kaldı**
- Hiçbir mevcut tablo/kolon/RLS silinmedi veya rename edilmedi
- Frontend / panel dokunulmadı

---

## 2. Şema Özeti

### automation_events
- `event_id`, `business_id`, `event_type`, `source`, `payload`
- `occurred_at`, `received_at`, `status`, `correlation_id`, `idempotency_key`

### automation_jobs
- Durumlar: `PENDING | PROCESSING | COMPLETED | RETRY | FAILED | MANUAL_REVIEW | CANCELLED`
- `priority`, `attempts`, `max_attempts`, `next_run_at`
- `locked_by`, `locked_at`, `lock_expires_at` (worker claim)
- `idempotency_key` unique (kısmi index)

### dv_claim_automation_jobs(worker_id, limit, lock_seconds)
- `FOR UPDATE SKIP LOCKED` ile atomik claim
- Yalnızca service_role

### RLS
- Admin: full
- business_staff: kendi `business_id` satırlarını SELECT
- Yazma: service_role (API/worker)

---

## 3. Çalışma Akışı (FAZ 1)

```
Sipariş başarılı
  → trackEvent (mevcut)
  → logAudit (mevcut)
  → onOrderCreated (yeni, non-blocking)
       → automation_events (order.created)
       → automation_jobs (sync.metrics)

Worker (ayrı process)
  → heartbeat
  → claimJobs (RPC)
  → handler (şimdilik skeleton)
  → completeJob / failJob (+ exponential backoff)
```

---

## 4. Ortam Değişkenleri (yeni)

| Değişken | Zorunlu | Açıklama |
|----------|---------|----------|
| `AUTOMATION_WORKER_SECRET` | Worker/API claim için | Bearer token |
| `AUTOMATION_WORKER_ID` | Opsiyonel | Worker kimliği |
| `AUTOMATION_POLL_MS` | Opsiyonel | Varsayılan 5000 |
| `AUTOMATION_CLAIM_LIMIT` | Opsiyonel | Varsayılan 5 |

Mevcut: `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_*` (değişmedi).

---

## 5. Uygulama Sırası (yönetici onayı sonrası)

1. Migration’ı Supabase SQL Editor’de çalıştır.
2. `lib/automation/**` ve `app/api/automation/jobs/route.ts` dosyalarını projeye kopyala.
3. `ORDER_SUBMIT_PATCH.md` yamasını uygula (tek blok).
4. Vercel / env’e `AUTOMATION_WORKER_SECRET` ekle.
5. Worker’ı ayrı process’te başlat (Railway/Fly/VM veya yerel `npx tsx`).
6. Smoke test:
   - Manuel: `enqueueAutomationJob({ jobType: "system.noop", ... })`
   - Worker’ın COMPLETED yaptığını doğrula
   - Gerçek sipariş → `automation_events` + `automation_jobs` satırı

---

## 6. Bilinçli Sınırlar (FAZ 1)

- AI analiz / Meta / Google handler’ları **yok** (FAZ 2+)
- `sync.metrics` gerçek ciro güncellemesi yapmıyor (iskelet)
- Yönetici paneli UI’si eklenmedi
- Voice admin asistanı yok
- Continuous deployment worker henüz production’a bağlanmadı

Bu sınırlar kasıtlıdır: önce kuyruk ve claim güvenilir çalışsın.

---

## 7. Regresyon Kontrol Listesi

- [ ] `npm run typecheck` (yeni dosyalar eklendikten sonra)
- [ ] Mevcut `/api/automation` cron hâlâ 401/200 davranışı aynı
- [ ] Sipariş WEB + VOICE hâlâ kayıt oluşturuyor
- [ ] Migration uygulanmadan sipariş hata vermiyor (emit sessiz atlar)
- [ ] RLS: staff yalnız kendi business job/event’lerini görür

---

## 8. Geri Alma

1. order-submit yamasındaki `void import("@/lib/automation")...` bloğunu sil.
2. Yeni route ve `lib/automation` klasörünü kaldır.
3. Migration DOWN bölümünü çalıştır (tablolar + RPC).

---

## 9. Sonraki Adım (FAZ 2 taslağı)

- Gerçek metrik pipeline (`orders` → günlük/haftalık ciro snapshot)
- AI snapshot’ta `revenueCents` hard-coded 0’ı kaldır
- Event → job routing tablosu (hangi event hangi job’ları üretir)
- Panelde basit “Otomasyon durumu” kartı (mevcut tasarım diliyle)

---

**FAZ 1 kod paketi hazır. Üretim migration ve dosya kopyası için yönetici onayı bekleniyor.**
