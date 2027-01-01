-- FAZ 6 — Yorum / itibar yönetimi (non-destructive)
-- Mevcut public.reviews tablosu korunur; genişletilmiş inbox ayrı tabloda.

create table if not exists public.review_inbox (
  id                uuid primary key default gen_random_uuid(),
  business_id       uuid not null references public.businesses(id) on delete cascade,
  source            text not null default 'manual'
                    check (source in ('manual', 'google', 'meta', 'internal', 'import')),
  external_id       text,
  author_name       text,
  author_key        text, -- telefon/email hash veya platform user id (PII minimize)
  rating            integer check (rating is null or (rating >= 1 and rating <= 5)),
  comment           text,
  language          text default 'tr',
  received_at       timestamptz not null default now(),
  -- sınıflandırma
  sentiment         text check (sentiment is null or sentiment in ('positive','negative','neutral')),
  labels            text[] not null default '{}',
  priority          text not null default 'normal'
                    check (priority in ('low','normal','high','critical')),
  classification    jsonb not null default '{}'::jsonb,
  -- eşleme
  matched_customer_id uuid,
  matched_order_id    uuid,
  -- yanıt
  reply_draft       text,
  reply_status      text not null default 'none'
                    check (reply_status in (
                      'none','draft','pending_approval','approved','rejected',
                      'sending','sent','failed','not_configured'
                    )),
  reply_text        text,
  platform_reply_id text,
  platform_result   jsonb,
  reply_error       text,
  approved_by       uuid,
  -- uyarı
  alert_sent_at     timestamptz,
  status            text not null default 'new'
                    check (status in ('new','classified','alerted','in_progress','resolved','ignored')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (business_id, source, external_id)
);

create index if not exists review_inbox_biz_priority_idx
  on public.review_inbox (business_id, priority, received_at desc);
create index if not exists review_inbox_reply_status_idx
  on public.review_inbox (business_id, reply_status);

create table if not exists public.review_reply_logs (
  id                uuid primary key default gen_random_uuid(),
  inbox_id          uuid not null references public.review_inbox(id) on delete cascade,
  business_id       uuid not null references public.businesses(id) on delete cascade,
  action            text not null,
  actor_id          uuid,
  payload           jsonb not null default '{}'::jsonb,
  created_at        timestamptz not null default now()
);

alter table public.review_inbox enable row level security;
alter table public.review_reply_logs enable row level security;

drop policy if exists review_inbox_staff on public.review_inbox;
create policy review_inbox_staff on public.review_inbox
  for all using (
    exists (
      select 1 from public.business_staff s
      where s.user_id = auth.uid() and s.business_id = review_inbox.business_id and s.active
    )
  ) with check (
    exists (
      select 1 from public.business_staff s
      where s.user_id = auth.uid() and s.business_id = review_inbox.business_id and s.active
    )
  );

drop policy if exists review_inbox_admin on public.review_inbox;
create policy review_inbox_admin on public.review_inbox
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists review_reply_logs_staff on public.review_reply_logs;
create policy review_reply_logs_staff on public.review_reply_logs
  for select using (
    exists (
      select 1 from public.business_staff s
      where s.user_id = auth.uid() and s.business_id = review_reply_logs.business_id and s.active
    )
  );

drop policy if exists review_reply_logs_admin on public.review_reply_logs;
create policy review_reply_logs_admin on public.review_reply_logs
  for all using (public.is_admin()) with check (public.is_admin());

-- DOWN
-- drop table if exists public.review_reply_logs;
-- drop table if exists public.review_inbox;
