-- =============================================================================
-- 20270102000002_business_memory.sql
-- FAZ 2 — İşletme metrik anlık görüntüleri (opsiyonel malzemeleştirme)
--
-- NON-DESTRUCTIVE. Mevcut tablolara dokunmaz.
-- Metrikler önce anlık compute ile de çalışır; bu tablo ölçek / geçmiş için.
-- =============================================================================

create table if not exists public.business_metric_snapshots (
  id              uuid primary key default gen_random_uuid(),
  business_id     uuid not null references public.businesses(id) on delete cascade,
  snapshot_date   date not null,
  window_days     integer not null default 1 check (window_days > 0),
  revenue_cents   bigint not null default 0 check (revenue_cents >= 0),
  order_count     integer not null default 0 check (order_count >= 0),
  avg_basket_cents integer,
  unique_customers integer not null default 0,
  new_customers   integer not null default 0,
  repeat_customers integer not null default 0,
  completed_orders integer not null default 0,
  source          text not null default 'orders',
  payload         jsonb not null default '{}'::jsonb,
  computed_at     timestamptz not null default now(),
  unique (business_id, snapshot_date, window_days)
);

create index if not exists business_metric_snapshots_biz_date_idx
  on public.business_metric_snapshots (business_id, snapshot_date desc);

alter table public.business_metric_snapshots enable row level security;

drop policy if exists biz_metric_snap_staff on public.business_metric_snapshots;
create policy biz_metric_snap_staff on public.business_metric_snapshots
  for select using (
    exists (
      select 1 from public.business_staff s
      where s.user_id = auth.uid()
        and s.business_id = business_metric_snapshots.business_id
        and s.active = true
    )
  );

drop policy if exists biz_metric_snap_admin on public.business_metric_snapshots;
create policy biz_metric_snap_admin on public.business_metric_snapshots
  for all using (public.is_admin()) with check (public.is_admin());

-- Yazma service_role ile (worker). authenticated insert yok.

comment on table public.business_metric_snapshots is
  'FAZ 2: Günlük sipariş metrik özeti. Net kâr alanı yok (maliyet verisi yok).';

-- -----------------------------------------------------------------------------
-- automation_event_routes — hangi olay hangi görevi üretir (FAZ 1 kuyruğu için)
-- -----------------------------------------------------------------------------
create table if not exists public.automation_event_routes (
  id              uuid primary key default gen_random_uuid(),
  event_type      text not null,
  job_type        text not null,
  priority        integer not null default 100,
  enabled         boolean not null default true,
  payload_template jsonb not null default '{}'::jsonb,
  unique (event_type, job_type)
);

alter table public.automation_event_routes enable row level security;

drop policy if exists automation_event_routes_admin on public.automation_event_routes;
create policy automation_event_routes_admin on public.automation_event_routes
  for all using (public.is_admin()) with check (public.is_admin());

insert into public.automation_event_routes (event_type, job_type, priority, payload_template)
values
  ('order.created', 'sync.metrics', 50, '{"reason":"order.created"}'::jsonb),
  ('order.completed', 'sync.metrics', 40, '{"reason":"order.completed"}'::jsonb)
on conflict (event_type, job_type) do nothing;

-- =============================================================================
-- DOWN
-- drop table if exists public.automation_event_routes;
-- drop table if exists public.business_metric_snapshots;
-- =============================================================================
