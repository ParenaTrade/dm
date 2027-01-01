# FAZ 3 Raporu — Google & Meta Hesap Bağlantıları

**Tarih:** 2027-01-02  
**Durum:** Kod paketi hazır · Üretim DB / OAuth uygulaması yapılandırılmadı  
**Kural:** Env yoksa **NOT_CONFIGURED** — sahte “bağlı” yok

---

## 1. Teslim

| Bileşen | Yol |
|---------|-----|
| Migration | `supabase/migrations/20270102000003_integration_connections.sql` |
| Tipler | `lib/integrations/types.ts` |
| Token şifreleme | `lib/integrations/crypto.ts` |
| Sağlayıcı kataloğu | `lib/integrations/providers.ts` |
| Bağlantı CRUD | `lib/integrations/connections.ts` |
| Meta OAuth | `lib/integrations/oauth/meta.ts` |
| Google OAuth | `lib/integrations/oauth/google.ts` |
| API status | `app/api/integrations/status/route.ts` |
| API connect | `app/api/integrations/connect/route.ts` |
| API disconnect | `app/api/integrations/disconnect/route.ts` |
| Callback Meta | `app/api/integrations/callback/meta/route.ts` |
| Callback Google | `app/api/integrations/callback/google/route.ts` |

---

## 2. Güvenlik

- Access / refresh token **yalnızca** `integration_tokens` tablosunda AES-256-GCM şifreli
- Token RLS ile authenticated’a kapalı (service_role)
- Client API yanıtlarında token **yok**
- OAuth `state` 15 dk, tek kullanımlık
- DampingVar reklam hesabı sahibi **değil**; işletme kendi hesabını bağlar

Sır anahtarı: `INTEGRATION_TOKEN_SECRET` (yoksa `LLM_KEY_SECRET` yedek)

---

## 3. Ortam değişkenleri

| Değişken | Amaç |
|----------|------|
| `META_APP_ID` | Meta uygulama |
| `META_APP_SECRET` | Meta gizli |
| `GOOGLE_CLIENT_ID` | Google OAuth |
| `GOOGLE_CLIENT_SECRET` | Google gizli |
| `INTEGRATION_TOKEN_SECRET` | Token vault (≥16 karakter) |
| `NEXT_PUBLIC_APP_URL` | Callback base URL (önerilir) |

Eksikse `GET /api/integrations/status` → `platformConfigured: false`, status `not_configured`.

---

## 4. API kullanımı

```http
GET  /api/integrations/status
POST /api/integrations/connect   { "provider": "meta" | "google_ads" | ... }
POST /api/integrations/disconnect { "provider": "meta" }
GET  /api/integrations/callback/meta?code&state
GET  /api/integrations/callback/google?code&state
```

Connect yanıtı:
- Başarı: `{ ok: true, authorizeUrl }`
- Yapılandırılmamış: `{ ok: false, code: "NOT_CONFIGURED", message }` + HTTP 503

---

## 5. Sağlayıcılar

Meta ailesi: `meta`, `instagram`, `facebook_page`, `meta_ads`  
Google ailesi: `google`, `google_ads`, `google_analytics`, `google_search_console`, `google_business_profile`

FAZ 3 kapsamı: **bağlantı + token saklama + durum**.  
Gerçek yayın / reklam oluşturma / insights senkronu FAZ 5+ job handler’larında (kuyruk hazır).

---

## 6. Panel notu

Mevcut panel tasarımına dokunulmadı.  
İleride `/panel?s=integrations` sekmesi `GET /api/integrations/status` ile doldurulabilir (ayrı UI fazı).

---

## 7. Uygulama sırası

1. Migration  
2. `lib/integrations/**` + `app/api/integrations/**` kopyala  
3. Env doldur (Meta Developer + Google Cloud OAuth client)  
4. OAuth redirect URI’leri kaydet:
   - `{APP_URL}/api/integrations/callback/meta`
   - `{APP_URL}/api/integrations/callback/google`
5. status endpoint ile `not_configured` / `pending` doğrula  
6. Gerçek connect yalnızca env + app review sonrası

---

## 8. Bilinçli sınırlar

- Reklam oluşturma / Instagram yayın API çağrıları yok (FAZ 5)
- Token refresh worker job’u iskelet (FAZ 9 recovery ile genişletilir)
- Panel UI bileşeni eklenmedi
- Google Ads developer token / Meta Business verification üretim şartları bu paketin dışında

---

## 9. Geri alma

Migration DOWN + `lib/integrations` + `app/api/integrations` sil.
