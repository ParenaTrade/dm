create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  kind text not null default 'soru' check (kind in ('soru','teklif','talep','randevu')),
  status text not null default 'yeni' check (status in ('yeni','takipte','kapandi')),
  name text, email text, phone text,
  marketing_consent boolean not null default false, consent_at timestamptz,
  messages jsonb not null default '[]',
  followed_up_at timestamptz,
  created_at timestamptz not null default now());
create table if not exists public.broadcasts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  body text not null check (char_length(body) between 5 and 500),
  created_at timestamptz not null default now());
create table if not exists public.broadcast_sends (
  broadcast_id uuid references public.broadcasts(id) on delete cascade,
  contact text not null, primary key (broadcast_id, contact));
create table if not exists public.supply_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null, monthly_qty numeric not null check (monthly_qty > 0),
  current_price numeric not null, offer_price numeric, supplier text);
alter table public.leads enable row level security;
alter table public.broadcasts enable row level security;
alter table public.broadcast_sends enable row level security; -- yalnız sunucu
alter table public.supply_items enable row level security;
do $$ declare t text; begin
  foreach t in array array['leads','broadcasts','supply_items'] loop
    execute format('drop policy if exists %I_member on public.%I', t, t);
    execute format('create policy %I_member on public.%I for all using (public.is_business_member(business_id) or public.is_admin()) with check (public.is_business_member(business_id) or public.is_admin())', t, t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
  end loop; end $$;
