# İşletme içe aktarma (ücretsiz) — kurulum

1. Supabase SQL Editor'de çalıştırın: `supabase/migrations/20261129000001_import_candidates.sql`
   (yalnızca yeni `import_candidates` tablosu; mevcut tablolara dokunmaz).
2. Dosyaları projeye kopyalayın (zip'teki yollar aynıdır). `admin.tsx` ve `dashpages.tsx`
   yalnızca menü/başlık satırı eklenmiş hâlleridir; kendi değişikliğiniz varsa 3 küçük farkı elle uygulayın.
3. Admin → Operasyon → **İşletme İçe Aktarma**: şehir/ilçe + kategori seç → **Tara** →
   listeden işaretle → (isteğe bağlı) **Görsel bağlantısı bul** → **Seçilenleri kaydet**.

## Nasıl çalışır
- Kaynak: OpenStreetMap (Nominatim ile bölge, Overpass ile işletme). Anahtar ve ücret yok.
- Kategoriler: restoran, kafe, market, pastane, fırın, kuruyemiş, şarküteri.
- Görsel: OSM `image` etiketi ve işletmenin KENDİ sitesindeki og:image / JSON-LD bağlantısı
  (robots.txt'e uyar, özel ağ adreslerine gitmez, dosya kopyalanmaz).
- Mükerrer: aynı telefon ya da aynı ad + 120 m içindeki mevcut işletme "Mükerrer olabilir" işaretlenir ve atlanır.
- Kaydedilen işletme: doğrulanmamış, sipariş almıyor, paket FREE (sahibi sonradan talep eder).

## Hukuki
- OSM verisi ODbL: sitede "© OpenStreetMap katkıcıları" atfı gösterin.
- Görseller işletmelere aittir; yayına almadan izin alın, talep hâlinde silin.
- Telefon/adres tek kişilik işletmelerde kişisel veri sayılabilir (KVKK): aydınlatma ve silme talebi sürecini hazır tutun.

## Test
`npx tsx scripts/import-selftest.ts` (ağ/DB gerekmez)
