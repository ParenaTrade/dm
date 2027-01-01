-- FAZ 5 — Pazarlama planı ve yayın logları (non-destructive)

create table if not exists public.marketing_automation_plans (
  id              uuid primary key default gen_random_uuid(),
  business_id     uuid not null references public.businesses(id) on delete cascade,
  goal            text not null default '',
  mode            text not null default 'manual_approval'
                  check (mode in ('manual_approval', 'auto_if_approved_setting')),
  status          text not null default 'draft',
  items           jsonb not null default '[]'::jsonb,
  sources         text[] not null default '{}',
  limitations     text[] not null default '{}',
  created_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists marketing_automation_plans_biz_idx
  on public.marketing_automation_plans (business_id, created_at desc);

create table if not exists public.marketing_publish_logs (
  id                uuid primary key default gen_random_uuid(),
  business_id       uuid not null references public.businesses(id) on delete cascade,
  plan_id           uuid references public.marketing_automation_plans(id) on delete set null,
  item_id           text,
  channel           text not null,
  status            text not null,
  platform_post_id  text,
  platform_result   jsonb,
  error_message     text,
  approved_by       uuid,
  job_id            uuid,
  created_at        timestamptz not null default now()
);

create index if not exists marketing_publish_logs_biz_idx
  on public.marketing_publish_logs (business_id, created_at desc);

-- İşletme yayın politikası (mevcut businesses'a kolon ekle — güvenli if not exists)
alter table public.businesses
  add column if not exists marketing_auto_publish boolean not null default false;

alter table public.marketing_automation_plans enable row level security;
alter table public.marketing_publish_logs enable row level security;

drop policy if exists mkt_plans_staff on public.marketing_automation_plans;
create policy mkt_plans_staff on public.marketing_automation_plans
  for all using (
    exists (
      select 1 from public.business_staff s
      where s.user_id = auth.uid() and s.business_id = marketing_automation_plans.business_id and s.active
    )
  ) with check (
    exists (
      select 1 from public.business_staff s
      where s.user_id = auth.uid() and s.business_id = marketing_automation_plans.business_id and s.active
    )
  );

drop policy if exists mkt_plans_admin on public.marketing_automation_plans;
create policy mkt_plans_admin on public.marketing_automation_plans
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists mkt_logs_staff on public.marketing_publish_logs;
create policy mkt_logs_staff on public.marketing_publish_logs
  for select using (
    exists (
      select 1 from public.business_staff s
      where s.user_id = auth.uid() and s.business_id = marketing_publish_logs.business_id and s.active
    )
  );

drop policy if exists mkt_logs_admin on public.marketing_publish_logs;
create policy mkt_logs_admin on public.marketing_publish_logs
  for all using (public.is_admin()) with check (public.is_admin());

-- DOWN
-- alter table public.businesses drop column if exists marketing_auto_publish;
-- drop table if exists public.marketing_publish_logs;
-- drop table if exists public.marketing_automation_plans;
