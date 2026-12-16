# TikBox — TikTok LIVE oyun abonelik sitesi (https://tikbox.tr)

Next.js 16 (App Router) · TypeScript · Tailwind 4 · Drizzle ORM + `pg` · Supabase PostgreSQL · Vercel.
Kimlik doğrulama özeldir (Supabase Auth KULLANILMAZ): `scrypt` şifre, `sessions` tablosu, `tikbox_session` httpOnly çerezi.

## TikBox altyapısı üzerinde çalışma şekli

Bu sürümde TikBox'ın arayüzü ve modülleri (üyelik, ödeme, e-posta, yönetim paneli, yasal sayfalar) TikBox
altyapı katmanıyla birleştirilmiştir:

| Altyapı katmanı | Projede nerede |
|---|---|
| Vercel + Supabase DB bağlantı katmanı (`SUPABASE_DB_URL` → `POSTGRES_URL` → `DATABASE_URL`, pooler/TLS düzeltmesi) | `src/db/index.ts` |
| Oyun oturumu motoru: lisans başına oturum, başlat/durdur, yayın linki `/live/<token>`, `GAME_ENGINE_URL` | `src/lib/game-sessions.ts`, `/api/sessions`, `/live/[token]`, `game_sessions` tablosu, Oyunlarım sayfası |
| Sistem durumu (`/api/health`: DB sağlayıcı/SSL/pooler, göç durumu, motor, Supabase) | `src/app/api/health/route.ts` |
| Örnek oyun BAS GAZA | `src/db/seed.ts` (`bas-gaza`) |

Kimlik, abonelik, ödeme ve lisans bu projede kalır: oturum açılan her lisans (`library_items`) bir veya daha fazla
yayın oturumu alabilir (Ajans planı 5, diğerleri 1; `GAME_SESSION_LIMIT` ile değişir).
**Not:** TikBox'ın Berkbey canlı stüdyosu (WebRTC, sohbet, sponsor/affiliate) ayrı bir kullanıcı modeli kullandığı için
bu pakete dahil edilmedi; TikBox'ın eski tablolarıyla (`users` serial id) AYNI veritabanına kurulmaz — **yeni, boş bir Supabase projesi** kullan. Eski şemalı mevcut veritabanında ise yalnızca `20261214_odeme_eposta.sql`, `20261216_tikbox_altyapi.sql` ve `20261217_yayinci_akisi.sql` göçlerini sırayla çalıştır (yerinde güncellenir, veri korunur).

## Kurulum

1. **Veritabanı** (Supabase → SQL Editor, sırayla):
   1. `supabase/schema.sql` (temel şema; BOŞ bir projede çalıştırılır).
   2. `supabase/migrations/20261214_odeme_eposta.sql` (ödeme, e-posta doğrulama, güvenlik; mevcut veritabanında da çalışır, tekrar çalıştırılabilir).
   2b. `supabase/migrations/20261216_tikbox_altyapi.sql` (oyun oturumları / `/live/<token>`; idempotent).
   2c. `supabase/migrations/20261217_yayinci_akisi.sql` (yayıncı kartlarına profil görseli: `live_streamers.avatar_url`; idempotent).
   _Kısayol:_ `supabase/kurulum-tek-dosya.sql` dört dosyayı sırayla birleştirir; boş projede tek seferde çalıştır.
   3. İlk yöneticiyi ata (önce o e-postayla kayıt ol):
      ```sql
      update public.users set role = 'admin' where email = 'sen@ornek.com';
      ```
   4. Canlıda eski demo hesap varsa sil: `delete from public.users where email = 'demo@tikbox.tr';`
   5. Fiyatları gir (`plan_prices`; `NULL` fiyat = o para biriminde satın alınamaz). Örnek migration dosyasının içinde.
2. `.env.example` dosyasını doldur (Vercel → Project → Environment Variables).
3. Katalog tohumlama: `npm run seed` (idempotent; demo veri YALNIZCA `SEED_DEMO=1` ve geliştirme ortamında).
4. `npm run dev` / `npm run build && npm start`.

## Ödeme yöntemleri

`PAYMENTS_ENABLED=paytr,stripe,bank,crypto` ile açılır. Eksik anahtarı olan yöntem **kapalı** sayılır ve arayüzde görünmez.
Abonelik/lisans YALNIZCA doğrulanmış "ödendi" olayından sonra, tek bir noktadan (`fulfillOrder`) ve idempotent açılır.

| Yöntem | Para birimi | Akış |
|---|---|---|
| **PayTR** (iFrame) | TRY | `/api/orders` → token → `/odeme/paytr/[no]`. Bildirim URL'sini PayTR panelinde tanımla: `https://ALANADIN/api/webhooks/paytr` |
| **Stripe** (Checkout) | `STRIPE_CURRENCIES` (varsayılan USD) | Webhook: `https://ALANADIN/api/webhooks/stripe` — olaylar: `checkout.session.completed`, `…async_payment_succeeded/failed`, `…expired`, `charge.refunded`, `charge.dispute.created` |
| **Havale/EFT** | TRY | Banka hesabı yönetici panelinden eklenir. Kullanıcı "ödemeyi yaptım" bildirir, yönetici onaylar. |
| **Kripto** | USD | `CRYPTO_MODE=manual`: cüzdan + TXID + yönetici onayı. `nowpayments`: IPN `https://ALANADIN/api/webhooks/nowpayments` |

- Tutar ve süre sunucuda `plan_prices`'tan hesaplanır; istemciden gelen tutar kullanılmaz.
- Kart bilgisi sitede girilmez, sunucuya uğramaz.
- Süre üst üste eklenir (aynı plan → mevcut abonelik uzar). Farklı plan yeni satır açar ve hemen başlar; eski plan kendi bitişine kadar sürer.
- İptal = yenilememe (`cancel_at_period_end`); erişim bitiş tarihine kadar sürer.
- Dekontlar özel Supabase Storage kovasında (`receipts`) tutulur; yönetici 60 sn'lik imzalı adresle görür. `SUPABASE_SERVICE_ROLE_KEY` gerekir.

## E-posta

`RESEND_API_KEY` + `EMAIL_FROM` **veya** `SMTP_*`. Gönderen alan adı için SPF, DKIM ve DMARC kayıtlarını ekle.
**E-posta doğrulaması kullanılmaz:** kayıt olan herkes doğrulanmış sayılır, doğrulama maili gitmez. Şifre sıfırlama ve e-posta adresi değiştirme (yeni adrese onay bağlantısı) e-posta ile çalışmaya devam eder.

## Güvenlik özeti

- Yönetici = `users.role='admin'`. Ortak şifre/çerez yok. Yönetici işlemleri `audit_logs`'a yazılır.
- Oturum anahtarı DB'de SHA-256 özeti; şifre değişince/sıfırlanınca diğer oturumlar kapanır.
- Hız sınırı Postgres tabanlı (serverless uyumlu): giriş, kayıt, doğrulama maili, şifre sıfırlama, sipariş, destek.
- IP için yalnızca `x-vercel-forwarded-for` / `x-real-ip`; başka proxy arkasındaysan `TRUST_PROXY=1`.
- Yeni tüm tablolarda RLS açık, politika yok (yalnızca sunucu bağlantısı erişir).
- `ensureSeeded()` istek yolundan kaldırıldı; demo hesap üretimde oluşturulmaz.

## Testler

```bash
npm i --no-save embedded-postgres @electric-sql/pglite
npm run build
npm run test:e2e        # gerçek PostgreSQL + üretim sunucusu + SMTP yakalayıcı, 149 kontrol
npm run check:schema    # SQL ile Drizzle şemasını sütun/indeks/FK düzeyinde karşılaştırır
```

## Yasal sayfalar

`/mesafeli-satis`, `/iade-kosullari`, `/gizlilik`, `/kvkk` **taslaktır**; yayına almadan önce hukuk danışmanıyla tamamlanmalıdır.

## Canlı izleyici sayısı

1. `supabase/migrations/20261218_canli_izleyici.sql` dosyasını **yayına almadan önce** çalıştır.
2. Ortam değişkenleri: `VIEWER_API_URL` (zorunlu), `VIEWER_API_KEY` (isteğe bağlı, `Bearer` olarak gider), `VIEWER_REFRESH_SECONDS` (varsayılan 20, en fazla 60).
3. API sözleşmesi: `GET $VIEWER_API_URL?handles=ali,veli` → `{ "streamers": [{ "handle": "ali", "viewers": 12, "isLive": true }] }`

Yenileme cron gerektirmez; ana sayfa açıkken `/api/streamers` sorgusu tetikler. Hata olursa son geçerli sayı en fazla 10 dakika gösterilir, sonra `—` görünür.

## Yayıncı etkileşim sayaçları (ana sayfa)

Ana sayfadaki üç sayaç (Toplam Beğeni / Toplam Yorum / Yeni Takipçi) **yalnızca veritabanındaki gerçek toplamları** gösterir
(`engagement_stats`). Veri yoksa "—" ve "Veriler toplanıyor" notu görünür; örnek rakam uydurulmaz.

1. Supabase SQL Editor'de `supabase/migrations/20261219_etkilesim_sayaclari.sql` dosyasını çalıştır (tekrar çalıştırmak güvenlidir).
2. Ortam değişkeni ekle: `ENGAGEMENT_INGEST_TOKEN` (en az 16 karakter, rastgele). Tanımlı değilse veri girişi kapalıdır.
3. Doğrulanmış kaynak (oyun motoru / veri sağlayıcı) artışları gönderir:

```bash
curl -X POST https://tikbox.tr/api/engagement \
  -H "Authorization: Bearer $ENGAGEMENT_INGEST_TOKEN" -H "content-type: application/json" \
  -d '{"batchId":"motor-2026-12-17T18:00","source":"oyun-motoru","likes":1200,"comments":340,"followers":18}'
```

Değerler **artıştır** (toplam değil). Aynı `batchId` ikinci kez gelirse işlenmez (yeniden denemede sayaç şişmez).
Okuma: `GET /api/engagement` (herkese açık). Tarayıcı 60 sn'de bir yeniler; bağlantı kesilirse son başarılı değerler gösterilir.
