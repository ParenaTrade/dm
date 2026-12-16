-- ============================================================================
-- TikMax × TikBox altyapısı — oyun oturumları (yayın bağlantısı: /live/<token>)
-- Supabase → SQL Editor'de çalıştır. Tekrar çalıştırmak güvenlidir (idempotent).
-- Önkoşul: supabase/schema.sql ve 20261214_odeme_eposta.sql çalıştırılmış olmalı.
-- ============================================================================

create table if not exists public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  library_item_id uuid not null references public.library_items (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  game_id uuid not null references public.games (id) on delete cascade,
  label text not null default 'Oturum 1',
  token text not null,                      -- yayın linki: /live/<token>
  status text not null default 'stopped',   -- running | stopped
  started_at timestamptz,
  stopped_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists game_sessions_token_unique on public.game_sessions (token);
create index if not exists game_sessions_user_idx on public.game_sessions (user_id);
create index if not exists game_sessions_item_idx on public.game_sessions (library_item_id);

-- Yazma yalnızca sunucu bağlantısından; RLS açık, politika yok.
alter table public.game_sessions enable row level security;

-- E-posta doğrulaması kullanılmıyor: mevcut tüm kullanıcılar doğrulanmış sayılır.
update public.users set email_verified_at = created_at where email_verified_at is null;
