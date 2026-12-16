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
