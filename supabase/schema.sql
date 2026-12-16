-- ============================================================================
-- TikMax — TikTok canlı yayın oyun platformu
-- Supabase (PostgreSQL) şeması. Vercel + Supabase kurulumu için SQL Editor'de
-- çalıştırın. Drizzle şeması ile birebir uyumludur (src/db/schema.ts) — compare.mts ile doğrulandı.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- GÜVENLİK KONTROLÜ: Bu şema BOŞ bir Supabase projesi içindir.
-- public.users / public.games / public.sessions tabloları başka bir projeye
-- (ör. Berkbey/BASGAZA) aitse burada durur ve ne yapılacağını söyler.
-- ----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'users')
     and not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'users' and column_name = 'referral_code') then
    raise exception 'Bu veritabanında başka bir projenin "users" tablosu var (referral_code sütunu yok). Bu TikMax şemasını YENİ ve boş bir Supabase projesinde çalıştır.';
  end if;
end $$;


-- ---------------------------------------------------------------- kullanıcılar
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  name text not null,
  password_hash text not null,
  tiktok_username text,
  role text not null default 'user',
  referral_code text not null,
  referred_by text,
  created_at timestamptz not null default now()
);
create unique index if not exists users_email_unique on public.users (email);
create unique index if not exists users_referral_unique on public.users (referral_code);

create table if not exists public.sessions (
  token text primary key,
  user_id uuid not null references public.users (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists sessions_user_idx on public.sessions (user_id);

-- --------------------------------------------------------------------- planlar
create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  kind text not null default 'full',
  tagline text not null default '',
  price_cents integer not null default 0,
  currency text not null default 'USD',
  interval text not null default 'month',
  duration_days integer not null default 30,
  features jsonb not null default '[]'::jsonb,
  highlighted boolean not null default false,
  active boolean not null default true,
  sort_order integer not null default 0
);
create unique index if not exists plans_slug_unique on public.plans (slug);

-- ---------------------------------------------------------------------- oyunlar
create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  title text not null,
  subtitle text not null default '',
  description text not null default '',
  category text not null default 'Arcade',
  cover_url text not null default '',
  accent text not null default '#ff3d68',
  badge text,
  is_free boolean not null default false,
  is_published boolean not null default true,
  featured boolean not null default false,
  player_count integer not null default 0,
  like_count integer not null default 0,
  tags jsonb not null default '[]'::jsonb,
  how_to_play jsonb not null default '[]'::jsonb,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists games_slug_unique on public.games (slug);

-- --------------------------------------------------- abonelikler ve ödemeler
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  plan_id uuid references public.plans (id) on delete set null,
  plan_slug text not null,
  plan_name text not null,
  status text not null default 'active',
  price_cents integer not null default 0,
  currency text not null default 'USD',
  auto_renew boolean not null default true,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists subscriptions_user_idx on public.subscriptions (user_id);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  subscription_id uuid references public.subscriptions (id) on delete set null,
  amount_cents integer not null default 0,
  currency text not null default 'USD',
  provider text not null default 'simulated',
  status text not null default 'paid',
  reference text not null,
  coupon_code text,
  created_at timestamptz not null default now()
);
create unique index if not exists payments_reference_unique on public.payments (reference);
create index if not exists payments_user_idx on public.payments (user_id);

create table if not exists public.library_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  game_id uuid not null references public.games (id) on delete cascade,
  license_key text not null,
  source text not null default 'subscription',
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists library_user_game_unique on public.library_items (user_id, game_id);
create unique index if not exists library_license_unique on public.library_items (license_key);

-- ------------------------------------------------------- canlı yayın & etkinlik
create table if not exists public.live_streamers (
  id uuid primary key default gen_random_uuid(),
  handle text not null,
  display_name text not null default '',
  game_title text not null default '',
  game_slug text,
  viewers integer not null default 0,
  is_live boolean not null default true,
  accent text not null default '#ff3d68',
  sort_order integer not null default 0
);
create unique index if not exists streamers_handle_unique on public.live_streamers (handle);

create table if not exists public.live_events (
  id uuid primary key default gen_random_uuid(),
  handle text not null,
  game_title text not null default '',
  type text not null default 'comment',
  message text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists live_events_created_idx on public.live_events (created_at);

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  topic text not null default 'Genel',
  message text not null,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create table if not exists public.coupons (
  code text primary key,
  percent_off integer not null default 20,
  active boolean not null default true,
  label text not null default ''
);

-- ------------------------------------------------------------------- RLS
alter table public.users enable row level security;
alter table public.sessions enable row level security;
alter table public.plans enable row level security;
alter table public.games enable row level security;
alter table public.library_items enable row level security;
alter table public.subscriptions enable row level security;
alter table public.payments enable row level security;
alter table public.live_streamers enable row level security;
alter table public.live_events enable row level security;
alter table public.support_tickets enable row level security;
alter table public.coupons enable row level security;   -- (orijinalde eksikti: kupon kodları anon anahtarla okunabiliyordu)

-- Herkes okuyabilir: katalog, planlar, canlı yayıncılar, etkinlikler
drop policy if exists "plans_are_public" on public.plans;
create policy "plans_are_public" on public.plans for select using (true);
drop policy if exists "games_are_public" on public.games;
create policy "games_are_public" on public.games for select using (is_published);
drop policy if exists "streamers_are_public" on public.live_streamers;
create policy "streamers_are_public" on public.live_streamers for select using (true);
drop policy if exists "events_are_public" on public.live_events;
create policy "events_are_public" on public.live_events for select using (true);
drop policy if exists "events_are_insertable" on public.live_events;

-- NOT: live_events ve support_tickets'e yazma yalnızca sunucudan (DATABASE_URL) yapılır;
-- herkese açık INSERT politikası bilerek yok (spam riski).

-- Kullanıcı kendi verisini görür/yönetir (service role bu politikaları atlar)
drop policy if exists "own_user_select" on public.users;
create policy "own_user_select" on public.users for select using (auth.uid() = id);
drop policy if exists "own_user_update" on public.users;
create policy "own_user_update" on public.users for update using (auth.uid() = id);
drop policy if exists "own_sessions" on public.sessions;
create policy "own_sessions" on public.sessions for all using (auth.uid() = user_id);
drop policy if exists "own_library" on public.library_items;
create policy "own_library" on public.library_items for all using (auth.uid() = user_id);
drop policy if exists "own_subscriptions" on public.subscriptions;
create policy "own_subscriptions" on public.subscriptions for select using (auth.uid() = user_id);
drop policy if exists "own_payments" on public.payments;
create policy "own_payments" on public.payments for select using (auth.uid() = user_id);
drop policy if exists "ticket_insert" on public.support_tickets;

-- --------------------------------------------------------------- realtime
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='live_events') then
    alter publication supabase_realtime add table public.live_events;
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='live_streamers') then
    alter publication supabase_realtime add table public.live_streamers;
  end if;
end $$;

-- ---------------------------------------------------------------- seed (planlar)
insert into public.plans (slug, name, kind, tagline, price_cents, currency, interval, duration_days, highlighted, sort_order, features)
values
  ('tam-erisim','Tam Erişim','full','127 oyunun hepsi tek üyelikte',1799,'USD','month',30,true,1,
   '["Tüm oyunlar + sonradan eklenen tüm oyunlar açık","Maxi Widget dahil","Yeni oyunlar ek ücretsiz","Telefon ve bilgisayar desteği"]'::jsonb),
  ('tek-oyun','Tek Oyun','single','Sadece yayınlayacağın oyun',24900,'TRY','once',30,false,2,
   '["30 günlük tekil lisans","Kalan süre başka oyuna taşınabilir"]'::jsonb),
  ('ajans','Ajans Paketi','agency','Yayıncı ekibin için toplu erişim',149900,'TRY','month',30,false,3,
   '["Sınırsız yayıncı","Ajans paneli"]'::jsonb),
  ('maxi-widget','Maxi Widget','widget','Hediye, yorum ve beğeni efektleri',25000,'TRY','month',30,false,4,
   '["Sesli yorum","Hediye efektleri"]'::jsonb),
  ('deneme','7 Gün Deneme','full','Kart istemez, ücretsiz dene',0,'TRY','once',7,false,5,
   '["7 gün seçili oyunlar"]'::jsonb)
on conflict (slug) do nothing;

insert into public.coupons (code, percent_off, label) values
  ('TIKTOK20', 20, 'TikTok yayıncısına %20 indirim'),
  ('YENIYIL30', 30, 'Yılbaşı kampanyası %30')
on conflict (code) do nothing;
