-- =============================================================================
-- 20270102000003_integration_connections.sql
-- FAZ 3 — Google / Meta hesap bağlantıları
--
-- NON-DESTRUCTIVE. Token'lar ayrı tabloda, şifreli blob; client'a asla dönülmez.
-- DampingVar reklam hesabı SAHİBİ DEĞİLDİR; işletme kendi hesabını bağlar.
-- =============================================================================

create table if not exists public.integration_connections (
  id                uuid primary key default gen_random_uuid(),
  business_id       uuid not null references public.businesses(id) on delete cascade,
  provider          text not null
                    check (provider in (
                      'meta',
                      'instagram',
                      'facebook_page',
                      'meta_ads',
                      'google',
                      'google_ads',
                      'google_analytics',
                      'google_search_console',
                      'google_business_profile'
                    )),
  status            text not null default 'pending'
                    check (status in (
                      'pending',
                      'connected',
                      'expired',
                      'revoked',
                      'error',
                      'not_configured'
                    )),
  external_account_id   text,
  external_account_name text,
  scopes            text[] not null default '{}',
  metadata          jsonb not null default '{}'::jsonb,
  connected_at      timestamptz,
  last_sync_at      timestamptz,
  last_error        text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (business_id, provider)
);

create index if not exists integration_connections_business_idx
  on public.integration_connections (business_id, provider);

create table if not exists public.integration_tokens (
  connection_id     uuid primary key references public.integration_connections(id) on delete cascade,
  access_token_enc  text not null,
  refresh_token_enc text,
  token_type        text default 'Bearer',
  expires_at        timestamptz,
  raw_meta_enc      text, -- ek alanlar şifreli JSON (isteğe bağlı)
  updated_at        timestamptz not null default now()
);

-- OAuth state (CSRF) — kısa ömürlü
create table if not exists public.integration_oauth_states (
  state             text primary key,
  business_id       uuid not null references public.businesses(id) on delete cascade,
  provider          text not null,
  user_id           uuid not null,
  redirect_path     text,
  created_at        timestamptz not null default now(),
  expires_at        timestamptz not null default (now() + interval '15 minutes')
);

create index if not exists integration_oauth_states_exp_idx
  on public.integration_oauth_states (expires_at);

alter table public.integration_connections enable row level security;
alter table public.integration_tokens enable row level security;
alter table public.integration_oauth_states enable row level security;

-- Staff: kendi işletmesinin bağlantı meta verisini okur (token YOK)
drop policy if exists integration_conn_staff_select on public.integration_connections;
create policy integration_conn_staff_select on public.integration_connections
  for select using (
    exists (
      select 1 from public.business_staff s
      where s.user_id = auth.uid()
        and s.business_id = integration_connections.business_id
        and s.active = true
    )
  );

drop policy if exists integration_conn_admin on public.integration_connections;
create policy integration_conn_admin on public.integration_connections
  for all using (public.is_admin()) with check (public.is_admin());

-- Tokens: RLS açık, policy YOK → yalnızca service_role
-- (authenticated select/insert engelli)

drop policy if exists integration_oauth_states_admin on public.integration_oauth_states;
create policy integration_oauth_states_admin on public.integration_oauth_states
  for all using (public.is_admin()) with check (public.is_admin());

create or replace function public.integration_connections_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists integration_connections_updated on public.integration_connections;
create trigger integration_connections_updated
  before update on public.integration_connections
  for each row execute function public.integration_connections_touch();

comment on table public.integration_connections is
  'FAZ 3: İşletme harici hesap bağlantıları. Token bu tabloda tutulmaz.';
comment on table public.integration_tokens is
  'FAZ 3: Şifreli OAuth token depolama. Yalnızca service_role erişir.';

-- =============================================================================
-- DOWN
-- drop table if exists public.integration_oauth_states;
-- drop table if exists public.integration_tokens;
-- drop table if exists public.integration_connections;
-- drop function if exists public.integration_connections_touch();
-- =============================================================================
