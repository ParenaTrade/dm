-- TikBox — Faz 4: canlı izleyici sayısı (idempotent). Önkoşul: schema.sql ve 20261217.
alter table public.live_streamers add column if not exists viewers_updated_at timestamptz;

create table if not exists public.live_feed_status (
  id text primary key,
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  last_error text
);
alter table public.live_feed_status enable row level security;
