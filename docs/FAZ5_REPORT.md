# FAZ 5 Raporu — Pazarlama Otomasyonu

**Tarih:** 2027-01-02  
**Mevcut panel formları:** Korundu (yeni zorunlu form yok)  
**Mevcut `/api/ai`:** Korundu

---

## 1. Teslim

| Bileşen | Yol |
|---------|-----|
| Tipler | `lib/marketing-automation/types.ts` |
| Plan üretici | `lib/marketing-automation/plan.ts` (mevcut `lib/ai`) |
| Yayın denemesi | `lib/marketing-automation/publish.ts` |
| Store | `lib/marketing-automation/store.ts` |
| Worker handler | `lib/automation/jobs/marketing-publish.ts` |
| API | `/api/marketing/plan`, `approve`, `publish`, `status` |
| Migration | `20270102000005_marketing_publish.sql` |

---

## 2. Akış

```
POST /api/marketing/plan { goal }
  → AI taslakları (Instagram, Reels, Meta Ads, Google Ads, SEO, iç kampanya)
  → not_configured kanallar ayrı işaretlenir
  → status: pending_approval

POST /api/marketing/approve { planId, decision: approve|reject, itemId? }
  → LEVEL 2 (content.approve)
  → enqueue marketing.publish (FAZ 1 varsa)

POST /api/marketing/publish { planId, itemId }
  → attemptPublish
  → NOT_CONFIGURED / NO_TOKEN / failed asla "published" sayılmaz
  → marketing_publish_logs kaydı
```

---

## 3. Yayın kuralları

| Kural | Uygulama |
|-------|----------|
| AI otomatik metin | Evet (taslak) |
| Otomatik platform yayını | Hayır (onay şart) |
| Bağlantı yok | `not_configured` |
| Sahte post id | Üretilmez |
| İç kampanya / SEO meta | Onay sonrası `internal:…` id (panel formu ile gerçek kayıt ayrı) |
| Token var, Graph publish eksik | `failed` + açıklayıcı mesaj (dürüst) |

`businesses.marketing_auto_publish` default **false**.

---

## 4. Worker yaması

`scripts/automation-worker.ts` içine:

```ts
case "marketing.publish": {
  const { runMarketingPublishJob } = await import("../lib/automation/jobs/marketing-publish");
  const result = await runMarketingPublishJob({
    planId: job.payload?.planId as string,
    itemId: job.payload?.itemId as string,
    businessId: (job.business_id || job.payload?.businessId) as string,
    approvedBy: job.payload?.approvedBy as string,
  });
  await completeJob({ jobId: job.job_id, workerId: WORKER_ID, result });
  break;
}
```

---

## 5. Deploy sırası

1. Migration  
2. `lib/marketing-automation/**`  
3. `app/api/marketing/**`  
4. Worker case (opsiyonel)  
5. FAZ 2+3 önerilir

---

## 6. Bilinçli sınırlar

- Meta Graph / Google Ads **gerçek publish API** tam entegrasyonu: token + hedef hesap (Page/IG/AdAccount) metadata sonrası  
- Panel UI sekmesi eklenmedi (mevcut AI menüsünden API çağrılabilir)  
- SEO teknik uygulama (robots/sitemap dosya yazımı) yapılmaz — yalnızca meta öneri metni
