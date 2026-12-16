-- ============================================================================
-- TikBox — TikTok canlı yayın oyun platformu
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
    raise exception 'Bu veritabanında başka bir projenin "users" tablosu var (referral_code sütunu yok). Bu TikBox şemasını YENİ ve boş bir Supabase projesinde çalıştır.';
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

-- ============================================================================
-- TikBox — Ödeme altyapısı, e-posta doğrulama ve güvenlik göçü
-- Supabase → SQL Editor'de çalıştır. Tekrar çalıştırmak güvenlidir (idempotent).
-- Önkoşul: önce supabase/schema.sql (temel şema) çalıştırılmış olmalı.
--
-- UYGULAMA SIRASI:
--   1) Bu dosyanın tamamını çalıştır.
--   2) İlk yöneticiyi ata:        update public.users set role='admin' where email='sen@ornek.com';
--      (önce siteye o e-postayla kayıt ol ve e-postanı doğrula)
--   3) Canlıdaki demo hesabı sil:  delete from public.users where email='demo@tikbox.tr';
-- ============================================================================

-- ---------- users ----------
alter table public.users add column if not exists email_verified_at timestamptz;
alter table public.users add column if not exists email_canonical text;
create index if not exists users_email_canonical_idx on public.users (email_canonical);

-- Mevcut kullanıcılar için kanonik e-posta: küçük harf; gmail/googlemail için "." ve "+etiket" kaldırılır.
update public.users set email_canonical =
  case
    when lower(split_part(email, '@', 2)) in ('gmail.com', 'googlemail.com')
      then replace(split_part(split_part(lower(email), '@', 1), '+', 1), '.', '') || '@gmail.com'
    else split_part(split_part(lower(email), '@', 1), '+', 1) || '@' || split_part(lower(email), '@', 2)
  end
where email_canonical is null;

-- ---------- sessions ----------
-- Oturum anahtarları artık SHA-256 özeti olarak saklanır. Eski (düz metin) oturumlar geçersiz olur,
-- kullanıcılar bir kez yeniden giriş yapar.
delete from public.sessions;

-- ---------- subscriptions / payments / coupons ----------
alter table public.subscriptions add column if not exists cancel_at_period_end boolean not null default false;

alter table public.payments add column if not exists order_id uuid;
create unique index if not exists payments_order_unique on public.payments (order_id);

alter table public.coupons add column if not exists expires_at timestamptz;
alter table public.coupons add column if not exists max_redemptions integer;
alter table public.coupons add column if not exists redeemed_count integer not null default 0;
alter table public.coupons add column if not exists per_user_limit integer not null default 1;
alter table public.coupons add column if not exists plan_slugs text[];

-- ---------- email_tokens ----------
create table if not exists public.email_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  purpose text not null,                    -- verify_email | reset_password | change_email
  token_hash text not null,                 -- ham token yalnızca e-postada; burada SHA-256 özeti
  new_email text,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists email_tokens_hash_unique on public.email_tokens (token_hash);
create index if not exists email_tokens_user_idx on public.email_tokens (user_id);

-- ---------- plan_prices ----------
create table if not exists public.plan_prices (
  plan_id uuid not null references public.plans(id) on delete cascade,
  currency text not null,                   -- TRY | USD
  amount_cents integer,                     -- null = fiyat belirlenmedi, satın alınamaz
  primary key (plan_id, currency)
);

-- Mevcut plan fiyatını kendi para biriminde taşı.
insert into public.plan_prices (plan_id, currency, amount_cents)
select id, currency, price_cents from public.plans
on conflict (plan_id, currency) do nothing;

-- Diğer para birimi için yer tutucu (FİYATI GÜNCELLE): boş bırakılırsa o para biriminde satın alınamaz.
insert into public.plan_prices (plan_id, currency, amount_cents)
select p.id, c.currency, case when p.price_cents = 0 then 0 else null end
from public.plans p cross join (values ('TRY'), ('USD')) as c(currency)
on conflict (plan_id, currency) do nothing;

-- Fiyat belirleme örnekleri (FİYATI GÜNCELLE — kendi fiyatlarını yaz):
-- update public.plan_prices set amount_cents = 59900 where currency = 'TRY' and plan_id = (select id from public.plans where slug = 'tam-erisim');
-- update public.plan_prices set amount_cents = 1499  where currency = 'USD' and plan_id = (select id from public.plans where slug = 'maxi-widget');

-- ---------- orders ----------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null,
  user_id uuid not null references public.users(id) on delete cascade,
  plan_id uuid references public.plans(id) on delete set null,
  plan_slug text not null,
  game_id uuid references public.games(id) on delete set null,
  provider text not null,                   -- paytr | stripe | bank | crypto | simulated | free
  currency text not null,
  subtotal_cents integer not null,
  discount_cents integer not null default 0,
  amount_cents integer not null,
  coupon_code text,
  status text not null default 'pending',   -- pending | awaiting_payment | awaiting_review | paid | failed | expired | canceled | refunded
  provider_ref text,
  provider_payment_ref text,
  notice jsonb,
  txid text,
  flag text,
  review_note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  expires_at timestamptz not null,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists orders_order_no_unique on public.orders (order_no);
create unique index if not exists orders_txid_unique on public.orders (txid);
create index if not exists orders_user_idx on public.orders (user_id);
create index if not exists orders_status_idx on public.orders (status);

-- ---------- payment_events (webhook tekrarını engeller) ----------
create table if not exists public.payment_events (
  provider text not null,
  event_id text not null,
  payload jsonb not null default '{}'::jsonb,
  processed_at timestamptz not null default now(),
  primary key (provider, event_id)
);

-- ---------- coupon_redemptions ----------
create table if not exists public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  coupon_code text not null,
  user_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index if not exists coupon_redemptions_order_unique on public.coupon_redemptions (order_id);
create index if not exists coupon_redemptions_user_idx on public.coupon_redemptions (user_id, coupon_code);

-- ---------- bank_accounts / crypto_wallets (yönetici panelinden yönetilir) ----------
create table if not exists public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  bank_name text not null,
  account_holder text not null,
  iban text not null,
  currency text not null default 'TRY',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.crypto_wallets (
  id uuid primary key default gen_random_uuid(),
  network text not null,                    -- TRC20 | ERC20 | BEP20 ...
  asset text not null,                      -- USDT | USDC
  address text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- rate_limits / audit_logs / referral_rewards ----------
create table if not exists public.rate_limits (
  key text primary key,
  count integer not null default 0,
  window_start timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  action text not null,
  entity text not null default '',
  entity_id text,
  meta jsonb not null default '{}'::jsonb,
  ip text,
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_created_idx on public.audit_logs (created_at);

create table if not exists public.referral_rewards (
  id uuid primary key default gen_random_uuid(),
  invitee_id uuid not null references public.users(id) on delete cascade,
  inviter_id uuid not null references public.users(id) on delete cascade,
  days integer not null default 7,
  granted_at timestamptz not null default now()
);
create unique index if not exists referral_rewards_invitee_unique on public.referral_rewards (invitee_id);
create index if not exists referral_rewards_inviter_idx on public.referral_rewards (inviter_id);

-- ---------- Row Level Security ----------
-- Yeni tabloların hepsinde RLS AÇIK, politika YOK: yalnızca sunucu bağlantısı (DATABASE_URL) erişir,
-- Supabase'in herkese açık anon anahtarı bu tablolara dokunamaz.
alter table public.email_tokens enable row level security;
alter table public.plan_prices enable row level security;
alter table public.orders enable row level security;
alter table public.payment_events enable row level security;
alter table public.coupon_redemptions enable row level security;
alter table public.bank_accounts enable row level security;
alter table public.crypto_wallets enable row level security;
alter table public.rate_limits enable row level security;
alter table public.audit_logs enable row level security;
alter table public.referral_rewards enable row level security;
alter table public.coupons enable row level security;

-- ---------- Havale dekontları için ÖZEL Storage kovası ----------
-- (Supabase'e özgü; storage şeması yoksa atlanır.) Kova herkese açık DEĞİLDİR.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false)
    on conflict (id) do update set public = false;
  end if;
end $$;

-- ---------- Uydurma/sabit pazarlama metinlerini düzelt ----------
update public.plans set tagline = 'Yayındaki tüm oyunlar tek üyelikte' where tagline like '127 oyun%';
update public.plans set features = replace(features::text, '127 oyun', 'yayındaki tüm oyunlar')::jsonb where features::text like '%127 oyun%';

-- ============================================================================
-- TikBox altyapısı — oyun oturumları (yayın bağlantısı: /live/<token>)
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

-- TikBox — Faz 4: canlı izleyici sayısı (idempotent). Önkoşul: schema.sql ve 20261217.
alter table public.live_streamers add column if not exists viewers_updated_at timestamptz;

create table if not exists public.live_feed_status (
  id text primary key,
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  last_error text
);
alter table public.live_feed_status enable row level security;


-- ============================================================================
-- TikBox — Faz 1: yayıncı etkileşim sayaçları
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
