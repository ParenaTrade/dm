create table if not exists public.supplier_offers (
  id uuid primary key default gen_random_uuid(),
  name text not null, unit text not null, price numeric not null check (price > 0),
  supplier text not null, active boolean not null default true);
create table if not exists public.supply_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  offer_id uuid not null references public.supplier_offers(id) on delete cascade,
  created_at timestamptz not null default now(), unique (business_id, offer_id));
alter table public.supplier_offers enable row level security;
alter table public.supply_requests enable row level security;
drop policy if exists offers_read on public.supplier_offers;
create policy offers_read on public.supplier_offers for select using (active or public.is_admin());
drop policy if exists offers_admin on public.supplier_offers;
create policy offers_admin on public.supplier_offers for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists requests_access on public.supply_requests;
create policy requests_access on public.supply_requests for all
  using (public.is_business_member(business_id) or public.is_admin())
  with check (public.is_business_member(business_id) or public.is_admin());
grant select on public.supplier_offers to anon, authenticated;
grant insert, update on public.supplier_offers to authenticated;
grant select, insert on public.supply_requests to authenticated;
