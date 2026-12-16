-- ============================================================================
-- TikBox — Canlı yayıncı akışı: yayıncı kartlarında profil görseli
-- Supabase → SQL Editor'de çalıştır. Tekrar çalıştırmak güvenlidir (idempotent).
-- Önkoşul: supabase/schema.sql çalıştırılmış olmalı.
--
-- avatar_url: yayıncının profil görseli (https:// ile başlayan adres). Boş bırakılırsa
-- kartta baş harfli yedek görsel gösterilir. Örnek:
--   update public.live_streamers set avatar_url = 'https://.../avatar.jpg' where handle = 'kullanici';
-- ============================================================================

alter table public.live_streamers add column if not exists avatar_url text;
