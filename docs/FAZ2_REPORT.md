# FAZ 2 Raporu — Merkezi Veri ve İşletme Hafızası

**Tarih:** 2027-01-02  
**Durum:** Kod paketi hazır · Üretim DB’sine uygulanmadı  
**Bağımlılık:** FAZ 1 automation core (event/job) önerilir; business-memory FAZ 1 olmadan da AI patch ile çalışır

---

## 1. Problem (FAZ 0/1 tespiti)

`app/api/ai/route.ts` → `buildSnapshot`:

- `revenueCents: 0`
- `avgBasketCents: 0`
- `repeatRate: 0`
- `hourHistogram` / `dayHistogram` sabit uydurma değerler

Oysa `getBusinessData` zaten `orders` (limit 60) yüklüyor. AI gerçek ciroyu görmüyordu.

---

## 2. Teslim edilenler

| Bileşen | Yol |
|---------|-----|
| Metrik tipleri | `lib/business-memory/types.ts` |
| Saf hesaplama | `lib/business-memory/compute.ts` |
| Public API | `lib/business-memory/index.ts` |
| sync.metrics handler | `lib/automation/jobs/sync-metrics.ts` |
| Migration (snapshot + event routes) | `supabase/migrations/20270102000002_business_memory.sql` |
| AI route yama notu | `docs/AI_ROUTE_PATCH.md` |
| Worker yama notu | `docs/WORKER_HANDLER_PATCH.md` |

---

## 3. Metrik kuralları (master prompt uyumu)

| Kural | Uygulama |
|-------|----------|
| Gerçek veri | `orders.total_cents` + status filtresi |
| Kaynak + asOf | Her `MetricValue` içinde `source`, `asOf` |
| Net kâr | `null` + açıklama; tahmin yok |
| Ciro ≠ profil cirosu | Growth profile ayrı `profileMonthlyRevenueCents` |
| Uydurma histogram | Yasak; sipariş yoksa sıfır dizi |
| DEMO | Bu pakette demo seed yok |

**Sayılan sipariş durumları:** NEW, CONFIRMED, PREPARING, READY, COMPLETED  
**Hariç:** REJECTED, CANCELLED

---

## 4. Akış

```
getBusinessData.orders
  → mapOrdersFromBusinessData
  → computeBusinessMemory
  → toAiStats
  → BusinessSnapshot.stats (AI)

order.created (FAZ 1 event)
  → job sync.metrics
  → runSyncMetricsJob
  → business_metric_snapshots upsert (migration varsa)
```

---

## 5. Uygulama sırası

1. (Opsiyonel) FAZ 1 migration + lib/automation kurulu olsun  
2. FAZ 2 migration: `20270102000002_business_memory.sql`  
3. `lib/business-memory/**` ve `lib/automation/jobs/sync-metrics.ts` kopyala  
4. `AI_ROUTE_PATCH.md` uygula  
5. `WORKER_HANDLER_PATCH.md` uygula  
6. typecheck + bir test siparişi → AI analyse’de ciro > 0 (sipariş varsa)

---

## 6. Bilinçli sınırlar

- `getBusinessData` order limiti hâlâ 60 (mevcut); tam tarihçe için ileride limit artırılabilir veya snapshot’tan okunur  
- Ürün kârlılığı: maliyet kolonu yok → yalnızca satış adedi/ciro  
- Reklam maliyeti / CAC / ROI: platform bağlantısı yok (FAZ 3) → hesaplanmaz  
- Panel UI kartı eklenmedi (tasarım koruma)  
- `lib/data/supabase.ts` büyük dosyasına dokunulmadı (yama AI route’ta)

---

## 7. Geri alma

1. AI `buildSnapshot` eski haline  
2. Worker case eski skeleton  
3. `lib/business-memory` sil  
4. Migration DOWN

---

## 8. FAZ 3’e hazırlık

- Google / Meta OAuth  
- Reklam harcaması ayrı metrik kaynağı olarak eklenecek (`source: "meta_ads"` vb.)  
- Ciro ile reklam harcaması asla toplanmayacak / karıştırılmayacak
