# Canlı destek, talep takibi, otomasyon
1. supabase/migrations/20261225000001_assistant_crm.sql dosyasını Supabase SQL Editor'de çalıştırın.
2. Ortam değişkenleri (yalnız sunucu): SUPABASE_SERVICE_ROLE_KEY, LLM_KEY_SECRET (mevcut), CRON_SECRET
   E-posta: RESEND_API_KEY, MAIL_FROM
   WhatsApp: WHATSAPP_TOKEN, WHATSAPP_PHONE_ID, WHATSAPP_TEMPLATE (onaylı, {{1}} tek değişken), WHATSAPP_API_VERSION (Meta panelindeki güncel sürüm)
3. Admin panelinde bir yapay zekâ sağlayıcısını etkinleştirin.
4. 15 dakikada bir: GET /api/automation, başlık "Authorization: Bearer <CRON_SECRET>"
5. İşletme ekranı: panel menüsünde "Talepler ve Canlı Destek". Herkese açık vitrin: /tedarik (teklifleri admin ekler).
6. 20261225000002_supply_showcase.sql dosyasını da çalıştırın.

Yayın öncesi: KVKK aydınlatma metni, ticari ileti için İYS kaydı/onayı; e-posta ve telefon sahipliği doğrulaması (şu an yok).
