# FAZ 6 Raporu — Yorum & İtibar Yönetimi

## Akış
1. Ingest (manuel / import / ileride Google-Meta sync job)
2. Sınıflandırma (sentiment + labels + priority)
3. Negatif → personel bildirimi + `review.negative_detected` event
4. `reply_draft` (taahhüt yok)
5. LEVEL 2 onay (`content.approve`)
6. Platform gönderim denemesi — **sahte sent yok**

## API
- `POST /api/reputation/ingest`
- `POST /api/reputation/reply` `{ action: approve|reject|send, inboxId, replyText? }`
- `GET /api/reputation/status`

## Kurallar
- AI verilmemiş söz vermez (iade/ücretsiz vaat yok)
- Google/Meta reply API tam değilse `failed` / `not_configured`
- Mevcut `reviews` tablosu silinmedi; `review_inbox` eklendi

## Worker
```ts
case "review.send_reply": {
  const { runReviewSendReplyJob } = await import("../lib/automation/jobs/review-handlers");
  ...
}
case "review.alert": {
  const { runReviewAlertJob } = await import("../lib/automation/jobs/review-handlers");
  ...
}
```
