-- =============================================================================
-- 20270102000001_automation_core.sql
-- FAZ 1 — DampingVar Automation Core (event bus + job queue)
--
-- NON-DESTRUCTIVE: Mevcut tabloları değiştirmez, silmez, yeniden adlandırmaz.
-- Geri dönüş: bu dosyanın sonundaki DOWN bölümü (manuel çalıştırılır).
--
-- Uygulama: Supabase SQL Editor'de yönetici onayı ile çalıştırın.
-- Tekrar çalıştırılabilir (IF NOT EXISTS / ADD COLUMN IF NOT EXISTS yok;
-- create table if not exists kullanılır).
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- -----------------------------------------------------------------------------
-- automation_events — merkezi olay günlüğü (append-oriented)
-- -----------------------------------------------------------------------------
create table if not exists public.automation_events (
  event_id          uuid primary key default gen_random_uuid(),
  business_id       uuid references public.businesses(id) on delete set null,
  event_type        text not null
                    check (char_length(event_type) between 1 and 96),
  source            text not null default 'system'
                    check (char_length(source) between 1 and 64),
  payload           jsonb not null default '{}'::jsonb,
  occurred_at       timestamptz not null default now(),
  received_at       timestamptz not null default now(),
  status            text not null default 'received'
                    check (status in ('received','processing','processed','failed','ignored')),
  correlation_id    uuid,
  idempotency_key   text,
  error_message     text,
  created_at        timestamptz not null default now()
);

create unique index if not exists automation_events_idempotency_uidx
  on public.automation_events (idempotency_key)
  where idempotency_key is not null;

create index if not exists automation_events_business_type_idx
  on public.automation_events (business_id, event_type, occurred_at desc);

create index if not exists automation_events_status_idx
  on public.automation_events (status, received_at)
  where status in ('received','processing');

create index if not exists automation_events_correlation_idx
  on public.automation_events (correlation_id)
  where correlation_id is not null;

comment on table public.automation_events is
  'FAZ 1: Merkezi otomasyon olay günlüğü. Mevcut analytics_events ile karıştırılmaz.';

-- -----------------------------------------------------------------------------
-- automation_jobs — görev kuyruğu
-- -----------------------------------------------------------------------------
create table if not exists public.automation_jobs (
  job_id            uuid primary key default gen_random_uuid(),
  business_id       uuid references public.businesses(id) on delete set null,
  event_id          uuid references public.automation_events(event_id) on delete set null,
  job_type          text not null
                    check (char_length(job_type) between 1 and 96),
  priority          integer not null default 100
                    check (priority between 0 and 1000),
  status            text not null default 'PENDING'
                    check (status in (
                      'PENDING','PROCESSING','COMPLETED','RETRY',
                      'FAILED','MANUAL_REVIEW','CANCELLED'
                    )),
  attempts          integer not null default 0 check (attempts >= 0),
  max_attempts      integer not null default 5 check (max_attempts >= 1),
  next_run_at       timestamptz not null default now(),
  locked_by         text,
  locked_at         timestamptz,
  lock_expires_at   timestamptz,
  payload           jsonb not null default '{}'::jsonb,
  result            jsonb,
  error_code        text,
  error_message     text,
  idempotency_key   text,
  correlation_id    uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  completed_at      timestamptz
);

create unique index if not exists automation_jobs_idempotency_uidx
  on public.automation_jobs (idempotency_key)
  where idempotency_key is not null;

create index if not exists automation_jobs_claim_idx
  on public.automation_jobs (status, priority desc, next_run_at)
  where status in ('PENDING','RETRY');

create index if not exists automation_jobs_business_idx
  on public.automation_jobs (business_id, status, created_at desc);

create index if not exists automation_jobs_locked_idx
  on public.automation_jobs (locked_by, lock_expires_at)
  where status = 'PROCESSING';

comment on table public.automation_jobs is
  'FAZ 1: Otomasyon görev kuyruğu. Worker claim / complete / fail kullanır.';

-- updated_at bakımı
create or replace function public.automation_jobs_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists automation_jobs_updated_at on public.automation_jobs;
create trigger automation_jobs_updated_at
  before update on public.automation_jobs
  for each row execute function public.automation_jobs_touch_updated_at();

-- -----------------------------------------------------------------------------
-- automation_job_history — deneme geçmişi (opsiyonel ama önerilir)
-- -----------------------------------------------------------------------------
create table if not exists public.automation_job_history (
  id                uuid primary key default gen_random_uuid(),
  job_id            uuid not null references public.automation_jobs(job_id) on delete cascade,
  attempt           integer not null,
  status            text not null,
  worker_id         text,
  error_code        text,
  error_message     text,
  duration_ms       integer,
  created_at        timestamptz not null default now()
);

create index if not exists automation_job_history_job_idx
  on public.automation_job_history (job_id, created_at desc);

-- -----------------------------------------------------------------------------
-- automation_worker_heartbeats — worker sağlık
-- -----------------------------------------------------------------------------
create table if not exists public.automation_worker_heartbeats (
  worker_id         text primary key,
  hostname          text,
  started_at        timestamptz not null default now(),
  last_seen_at      timestamptz not null default now(),
  meta              jsonb not null default '{}'::jsonb
);

-- -----------------------------------------------------------------------------
-- Claim RPC — atomik görev alma (worker güvenliği)
-- -----------------------------------------------------------------------------
create or replace function public.dv_claim_automation_jobs(
  p_worker_id text,
  p_limit integer default 5,
  p_lock_seconds integer default 300
)
returns setof public.automation_jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit int := greatest(1, least(coalesce(p_limit, 5), 50));
  v_lock  int := greatest(30, least(coalesce(p_lock_seconds, 300), 3600));
begin
  if p_worker_id is null or length(trim(p_worker_id)) < 3 then
    raise exception 'worker_id required';
  end if;

  return query
  with candidates as (
    select j.job_id
    from public.automation_jobs j
    where j.status in ('PENDING', 'RETRY')
      and j.next_run_at <= now()
      and (
        j.locked_at is null
        or j.lock_expires_at is null
        or j.lock_expires_at < now()
      )
    order by j.priority desc, j.next_run_at asc
    for update skip locked
    limit v_limit
  ),
  updated as (
    update public.automation_jobs j
    set
      status = 'PROCESSING',
      locked_by = p_worker_id,
      locked_at = now(),
      lock_expires_at = now() + make_interval(secs => v_lock),
      attempts = j.attempts + 1,
      updated_at = now()
    from candidates c
    where j.job_id = c.job_id
    returning j.*
  )
  select * from updated;
end;
$$;

revoke all on function public.dv_claim_automation_jobs(text, integer, integer) from public, anon, authenticated;
-- Yalnızca service_role (worker) çağırır; grant runtime'da service role ile gelir.

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.automation_events enable row level security;
alter table public.automation_jobs enable row level security;
alter table public.automation_job_history enable row level security;
alter table public.automation_worker_heartbeats enable row level security;

-- Admin tümünü görür
drop policy if exists automation_events_admin_all on public.automation_events;
create policy automation_events_admin_all on public.automation_events
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists automation_jobs_admin_all on public.automation_jobs;
create policy automation_jobs_admin_all on public.automation_jobs
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists automation_job_history_admin_all on public.automation_job_history;
create policy automation_job_history_admin_all on public.automation_job_history
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists automation_worker_heartbeats_admin_all on public.automation_worker_heartbeats;
create policy automation_worker_heartbeats_admin_all on public.automation_worker_heartbeats
  for all using (public.is_admin()) with check (public.is_admin());

-- İşletme personeli yalnızca kendi işletmesinin event/job kayıtlarını okur
drop policy if exists automation_events_staff_select on public.automation_events;
create policy automation_events_staff_select on public.automation_events
  for select using (
    business_id is not null
    and exists (
      select 1 from public.business_staff s
      where s.user_id = auth.uid()
        and s.business_id = automation_events.business_id
        and s.active = true
    )
  );

drop policy if exists automation_jobs_staff_select on public.automation_jobs;
create policy automation_jobs_staff_select on public.automation_jobs
  for select using (
    business_id is not null
    and exists (
      select 1 from public.business_staff s
      where s.user_id = auth.uid()
        and s.business_id = automation_jobs.business_id
        and s.active = true
    )
  );

-- Not: Insert/update/delete normal kullanıcıya kapalıdır.
-- Event emit ve job claim service_role (worker / sunucu) ile yapılır.

-- =============================================================================
-- DOWN (geri dönüş planı — gerekirse manuel çalıştırın)
-- =============================================================================
-- drop function if exists public.dv_claim_automation_jobs(text, integer, integer);
-- drop table if exists public.automation_job_history;
-- drop table if exists public.automation_worker_heartbeats;
-- drop table if exists public.automation_jobs;
-- drop table if exists public.automation_events;
-- drop function if exists public.automation_jobs_touch_updated_at();
