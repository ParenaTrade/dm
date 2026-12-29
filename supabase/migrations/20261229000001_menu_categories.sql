create table if not exists public.menu_categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null, sort_order integer not null default 0, visible boolean not null default true,
  unique (business_id, name));
create table if not exists public.menu_category_items (
  category_id uuid not null references public.menu_categories(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  sort_order integer not null default 0, primary key (category_id, product_id));
alter table public.menu_categories enable row level security;
alter table public.menu_category_items enable row level security;
drop policy if exists mc_read on public.menu_categories;
create policy mc_read on public.menu_categories for select using (true);
drop policy if exists mc_write on public.menu_categories;
create policy mc_write on public.menu_categories for all
  using (public.is_admin() or public.is_business_member(business_id))
  with check (public.is_admin() or public.is_business_member(business_id));
drop policy if exists mci_read on public.menu_category_items;
create policy mci_read on public.menu_category_items for select using (true);
drop policy if exists mci_write on public.menu_category_items;
create policy mci_write on public.menu_category_items for all
  using (exists (select 1 from public.menu_categories c where c.id = category_id and (public.is_admin() or public.is_business_member(c.business_id))))
  with check (exists (select 1 from public.menu_categories c join public.products p on p.business_id = c.business_id where c.id = category_id and p.id = product_id and (public.is_admin() or public.is_business_member(c.business_id))));
grant select on public.menu_categories, public.menu_category_items to anon, authenticated;
grant insert, update, delete on public.menu_categories, public.menu_category_items to authenticated;
