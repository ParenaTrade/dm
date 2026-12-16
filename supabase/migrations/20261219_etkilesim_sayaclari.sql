-- ============================================================================
-- TikBox — Faz 1: yayıncı etkileşim sayaçları (idempotent).
-- Supabase → SQL Editor'de çalıştır. Tekrar çalıştırmak güvenlidir.
-- Önkoşul: supabase/schema.sql çalıştırılmış olmalı.
--
-- engagement_stats   : toplam beğeni / yorum / yeni takipçi. Satır YOKSA veri yok demektir;
--                      ana sayfa "—" gösterir, örnek/uydurma değer yazılmaz.
-- engagement_batches : gelen her veri paketi bir kez işlenir (batch_id tekrarında toplam artmaz).
-- Yazma yalnızca sunucu bağlantısından (POST /api/engagement + ENGAGEMENT_INGEST_TOKEN).
-- ============================================================================

create table if not exists public.engagement_stats (
  metric text primary key check (metric in ('likes', 'comments', 'followers')),
  total bigint not null default 0 check (total >= 0),
  source text,
  updated_at timestamptz not null default now()
);

create table if not exists public.engagement_batches (
  batch_id text primary key,
  source text not null,
  likes bigint not null default 0 check (likes >= 0),
  comments bigint not null default 0 check (comments >= 0),
  followers bigint not null default 0 check (followers >= 0),
  created_at timestamptz not null default now()
);

alter table public.engagement_stats enable row level security;
alter table public.engagement_batches enable row level security;
