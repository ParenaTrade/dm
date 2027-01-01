# AUTOMATION_ARCHITECTURE.md — DampingVar FAZ 0 (Mevcut + Hedef)

## 1. Mevcut Otomasyon Durumu

### Ne var?
- **Cron endpoint:** `GET /api/automation`
  - 24 saattir `yeni` duran leads için tek seferlik bilgilendirme
  - Son 7 günün broadcasts’larını `marketing_consent=true` kişilere gönderim
  - `broadcast_sends` ile tekrar gönderim engeli
  - `CRON_SECRET` koruması
- **AI growth döngüsü:** Analiz → öneri kaydı → işletme Evet/Hayır → görev güncelleme (manuel tetik)
- **Lead chatbot:** `/api/assistant` anlık LLM yanıtı
- **Bildirim:** `bizNotify` + `notifications` tablosu

### Ne yok?
- Merkezi olay standardı
- Kalıcı görev kuyruğu + worker heartbeat
- Retry / exponential backoff / dead-letter
- İşletme bazlı job izolasyonu (genel)
- 7/24 bağımsız process
- Dış platform (Google/Meta) senkron job’ları
- Onay seviyeli (LEVEL 1/2/3) merkezi motor
- Recovery / yarım kalan görev kurtarma

**Sonuç:** Mevcut “otomasyon” dar ve senkron/cron tabanlıdır. Master prompt’taki “merkezi AI karar motoru + uzman modüller + doğrulanmış işlem zinciri” henüz kurulmamıştır.

---

## 2. Hedef Mimari (FAZ 1+ için taslak — henüz uygulanmadı)

```
┌─────────────────────────────────────────────────────────────┐
│                     Vercel (Next.js)                        │
│  Web UI · Panel · Mevcut API’ler · /api/automation (cron)   │
│  Yeni: /api/automation/events · jobs · approvals            │
└───────────────────────────┬─────────────────────────────────┘
                            │ events / job status
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                     Supabase                                │
│  Mevcut tablolar + automation_events + automation_jobs      │
│  + integration_connections + approvals + ai_call_logs       │
│  RLS: business_id izolasyonu korunsun                       │
└───────────────────────────┬─────────────────────────────────┘
                            │ poll / claim
                            ▼
┌─────────────────────────────────────────────────────────────┐
│              Bağımsız Node.js Worker (7/24)                 │
│  claim jobs → process → update status → heartbeat           │
│  retry / DLQ / recovery                                     │
│  Gemini / Google / Meta adapter’lar                         │
└─────────────────────────────────────────────────────────────┘
```

### Olay Standardı (hedef alanlar)
```
event_id, business_id, event_type, source, payload,
occurred_at, received_at, status, correlation_id, idempotency_key
```

### Görev Durumları (hedef)
`PENDING | PROCESSING | COMPLETED | RETRY | FAILED | MANUAL_REVIEW | CANCELLED`

### Onay Seviyeleri
| Level | Örnek | Davranış |
|-------|-------|----------|
| 1 AUTOMATIC | Veri toplama, sınıflandırma, taslak | Otomatik |
| 2 APPROVAL | Müşteri yanıtı, kampanya yayın, reklam başlat | Yönetici onayı |
| 3 CRITICAL | Finansal, hukuki, güvenlik | Üst yönetici + log |

### Klasör Önerisi (mevcut mimariye uyumlu)
```
lib/automation/
  core/           # event bus, job claim, status machine
  events/
  jobs/
  workers/        # veya ayrı package
  workflows/
  integrations/   # google/, meta/
  decisions/
  approvals/
  notifications/
  monitoring/
  recovery/
  security/
  reporting/
```
Vercel içinde yalnızca ince API katmanı; ağır iş worker’da.

---

## 3. Mevcut Kod ile Entegrasyon Noktaları (dokunulmadan genişletilebilir)

| Mevcut nokta | Ekleme şekli |
|--------------|--------------|
| `placeOrder` (order-submit) | Başarılı insert sonrası `automation_events` emit (yeni helper) |
| `/api/ai` growth | Mevcut akış korunur; ileride event tetikler |
| `reviews` insert | Negatif tespit → event |
| `/api/automation` cron | Korunur; ek olarak job claim worker’a bırakılır |
| `bizNotify` | Onay bekleyen işler için de kullanılır |

**Prensip:** Mevcut endpoint’ler silinmez/yeniden adlandırılmaz. Yeni özellikler yeni route + yeni tablolar + worker üzerinden eklenir.

---

## 4. Worker Deployment Notu

- Vercel serverless **sürekli worker değildir**.
- Ayrı Node.js process (Railway, Fly.io, Render, GCP Cloud Run job, VM) önerilir.
- Worker ↔ API: `AUTOMATION_WORKER_SECRET` veya mTLS / signed requests.
- Ortam: `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI`/`llm` erişimi, Meta/Google secret’ları yalnızca worker’da.

---

## 5. FAZ 0 Sonucu

Mevcut otomasyon **çalışan ama sınırlı**. Hedef mimari net; uygulama FAZ 1’de (onay sonrası) event + job tabloları + minimal claim API + iskelet worker ile başlayacak. Gerçek Google/Meta bağlantıları FAZ 3’e kadar **NOT CONFIGURED** olarak işaretlenecek; sahte başarı gösterilmeyecek.
