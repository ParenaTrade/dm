# FAZ 4 Raporu — AI Business Intelligence / Decision Engine

**Tarih:** 2027-01-02  
**Durum:** Kod paketi hazır · Üretim DB değişikliği zorunlu değil  
**Mevcut `/api/ai`:** Korundu

---

## 1. Teslim

| Bileşen | Yol |
|---------|-----|
| Tipler | `lib/decision-engine/types.ts` |
| Engine | `lib/decision-engine/engine.ts` |
| Senaryolar | `lib/decision-engine/scenarios.ts` |
| Uzmanlar | `lib/decision-engine/experts/*` |
| API | `app/api/ai/decision/route.ts` |

**Uzman modüller:** BI, Marketing, Customer, Advertising, Financial, Operations, SEO, Competitor, Voice Admin

---

## 2. API

```http
GET  /api/ai/decision
POST /api/ai/decision
Content-Type: application/json
{ "question": "overview", "windowDays": 30 }
```

**Sorular:**  
`overview`, `why_sales_down`, `top_selling_product`, `most_profitable_product`,  
`which_campaign_brings_customers`, `which_ad_wastes_budget`, `which_customer_segment_lost`,  
`competitor_price_change`, `best_campaign_scenario`, `how_to_use_ad_budget`, `why_seo_declining`

**Yanıt:** findings[], scenarios[], recommendedScenarioId, managerSummary, sourcesUsed, limitations[]

---

## 3. Dürüstlük kuralları

| Durum | Davranış |
|-------|----------|
| COGS yok | En kârlı ürün / net kâr üretilmez |
| Meta/Google spend yok | Reklam israfı / ROI null + NOT_CONFIGURED dili |
| Rakip modülü yok | competitor finding confidence: none |
| Senaryo +% etki | `assumptions` + `confidence: low` + “illustrative / garanti değil” |
| Otomatik yayın | Yok — yalnızca suggestedActions metni |

---

## 4. Bağımlılıklar

- **FAZ 2** `lib/business-memory` → gerçek ciro/sepet (yoksa boş memory)
- **FAZ 3** `lib/integrations` → bağlantı durumu (yoksa bağlı değil)
- **Mevcut** `getBusinessData`, `businessActorLite`

Migration zorunlu değil (FAZ 4 saf hesap + API).

---

## 5. Uygulama

```bash
cp -R faz4/lib/decision-engine <proje>/lib/
mkdir -p <proje>/app/api/ai/decision
cp faz4/app/api/ai/decision/route.ts <proje>/app/api/ai/decision/
```

FAZ 2’nin deploy edilmiş olması önerilir.

---

## 6. Bilinçli sınırlar

- LLM çağrısı yok (deterministik kurallar + gerçek metrik); maliyet kontrolü
- Panel UI kartı yok
- Senaryolar kampanyayı otomatik oluşturmaz
- SEO/rakip/reklam derin analiz sonraki fazlar

---

## 7. Geri alma

`lib/decision-engine` + `app/api/ai/decision` silinmesi yeterli.
