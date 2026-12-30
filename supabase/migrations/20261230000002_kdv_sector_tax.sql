-- =====================================================================
-- FAZ 13 — Sektörel KDV tespiti ve otomatik sipariş KDV hesaplama
--
-- İlkeler:
--  * Oranlar KODA GÖMÜLMEZ: sektör/kategori varsayılanları `kdv_rate_policies`
--    tablosundadır ve yönetici panelinden güncellenir (mevzuat değişikliği).
--  * Eşleşmeyen sektöre TAHMİNİ oran atanmaz; işletme `kdv_needs_review`
--    ile işaretlenir ve `kdv_verified_at` boş kalır.
--  * Manuel/yönetici kaynaklı işletme oranı (`kdv_rate_source` = manual|admin)
--    sonraki içe aktarmalarda EZİLMEZ.
--  * Geçmiş siparişlerin KDV verisi yeniden hesaplanmaz; `order_details`
--    satırları güncellenemez/silinemez (değiştirilemez kayıt).
--  * Sipariş + kalemleri tek RPC içinde, tek işlemde yazılır; kısmi sipariş oluşmaz.
--  * Mevcut RLS politikaları korunur; yeni tablolarda da RLS açıktır.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) KDV oran politikaları (sektör + kategori bazlı; admin yönetir)
-- ---------------------------------------------------------------------
create table if not exists public.kdv_rate_policies (
  id uuid primary key default gen_random_uuid(),
  -- Kanonik sektör anahtarı (restoran, kafe, pastane, market, magaza, hizmet, yapi ...)
  sector_key text not null,
  -- Kategori istisnası ('' = sektör varsayılanı; ör. 'alkollu')
  category text not null default '',
  rate numeric(5,2) not null check (rate >= 0 and rate <= 100),
  label text not null default '',
  legal_basis text,
  active boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (sector_key, category)
);

alter table public.kdv_rate_policies enable row level security;

drop policy if exists kdv_rate_policies_select on public.kdv_rate_policies;
create policy kdv_rate_policies_select on public.kdv_rate_policies
  for select using (true);

drop policy if exists kdv_rate_policies_admin_insert on public.kdv_rate_policies;
create policy kdv_rate_policies_admin_insert on public.kdv_rate_policies
  for insert to authenticated with check (public.is_admin());

drop policy if exists kdv_rate_policies_admin_update on public.kdv_rate_policies;
create policy kdv_rate_policies_admin_update on public.kdv_rate_policies
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists kdv_rate_policies_admin_delete on public.kdv_rate_policies;
create policy kdv_rate_policies_admin_delete on public.kdv_rate_policies
  for delete to authenticated using (public.is_admin());

revoke all on table public.kdv_rate_policies from anon;
grant select on table public.kdv_rate_policies to authenticated;

-- Başlangıç değerleri (Türkiye mevzuatı — yiyecek/içecek sunumu %10, alkollü içecekler %20).
-- Mevzuat değişince yönetici panelinden güncellenir; bu satırlar yalnız ilk kurulum içindir.
insert into public.kdv_rate_policies (sector_key, category, rate, label, legal_basis) values
  ('restoran', '', 10, 'Restoran — yiyecek ve alkolsüz içecek sunumu', 'KDVK m.28 / 2007/13033 sayılı BKK: yiyecek-içecek sunumu %10'),
  ('restoran', 'alkollu', 20, 'Restoran — alkollü içecekler', 'Alkollü içecekler genel oran %20'),
  ('kafe', '', 10, 'Kafe — yiyecek ve alkolsüz içecek sunumu', 'KDVK m.28 / 2007/13033 sayılı BKK: yiyecek-içecek sunumu %10'),
  ('kafe', 'alkollu', 20, 'Kafe — alkollü içecekler', 'Alkollü içecekler genel oran %20'),
  ('pastane', '', 10, 'Pastane — unlu mamul / tatlı sunumu', 'KDVK m.28 / 2007/13033 sayılı BKK: yiyecek sunumu %10')
on conflict (sector_key, category) do nothing;

-- ---------------------------------------------------------------------
-- 2) businesses: kdv_rate_source, kdv_verified_at, kdv_needs_review
--    (kdv_rate zaten var — 20261021000001_faz12c_orders_hardening)
-- ---------------------------------------------------------------------
alter table public.businesses alter column kdv_rate drop not null;
alter table public.businesses alter column kdv_rate type numeric(5,2) using kdv_rate::numeric(5,2);

do $$
declare c record;
begin
  -- Eski sabit liste kontrolü (0,1,10,18,20) mevzuat dışı oranları engelliyordu; aralık kontrolüne geçilir.
  for c in
    select conname from pg_constraint
    where conrelid = 'public.businesses'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%kdv_rate%'
  loop
    execute format('alter table public.businesses drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.businesses
  add constraint businesses_kdv_rate_range check (kdv_rate is null or (kdv_rate >= 0 and kdv_rate <= 100));

alter table public.businesses add column if not exists kdv_rate_source text not null default 'manual';
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.businesses'::regclass and conname = 'businesses_kdv_rate_source_check'
  ) then
    alter table public.businesses
      add constraint businesses_kdv_rate_source_check
      check (kdv_rate_source in ('sector_default', 'admin', 'manual'));
  end if;
end $$;

alter table public.businesses add column if not exists kdv_verified_at timestamptz;
alter table public.businesses add column if not exists kdv_needs_review boolean not null default false;

-- ---------------------------------------------------------------------
-- 3) products: kdv_included (+ aralık kontrolü)
--    Mevcut fiyatlar KDV HARİÇ kabul edilir → varsayılan false (davranış değişmez).
-- ---------------------------------------------------------------------
alter table public.products alter column kdv_rate type numeric(5,2) using kdv_rate::numeric(5,2);

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.products'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%kdv_rate%'
  loop
    execute format('alter table public.products drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.products
  add constraint products_kdv_rate_range check (kdv_rate is null or (kdv_rate >= 0 and kdv_rate <= 100));

alter table public.products add column if not exists kdv_included boolean not null default false;

-- ---------------------------------------------------------------------
-- 4) import_candidates: sektör anahtarına kafe/pastane + İngilizce anahtarlar
-- ---------------------------------------------------------------------
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.import_candidates'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%sector_key%'
  loop
    execute format('alter table public.import_candidates drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.import_candidates
  add constraint import_candidates_sector_key_check
  check (sector_key in (
    'restoran', 'kafe', 'pastane', 'market', 'magaza', 'hizmet', 'yapi',
    'restaurant', 'cafe', 'bakery'
  ));

-- ---------------------------------------------------------------------
-- 5) orders: KDV tutar alanları + hesaplama anlık görüntüsü
--    (Geçmiş siparişler GERİYE DÖNÜK hesaplanmaz; yeni siparişlerde dolar.)
-- ---------------------------------------------------------------------
alter table public.orders add column if not exists subtotal_amount numeric(12,2);
alter table public.orders add column if not exists tax_amount numeric(12,2);
alter table public.orders add column if not exists total_amount numeric(12,2);
alter table public.orders add column if not exists kdv_rate numeric(5,2);
alter table public.orders add column if not exists tax_calculation_snapshot jsonb;

comment on column public.orders.subtotal_amount is 'KDV hariç matrah (kampanya indirimi sonrası) — sipariş anındaki değer';
comment on column public.orders.tax_amount is 'Toplam KDV tutarı — sipariş anındaki değer';
comment on column public.orders.total_amount is 'KDV dahil genel toplam — sipariş anındaki değer';
comment on column public.orders.kdv_rate is 'Tek oranlı siparişlerde bilgi amaçlı KDV oranı; karma oranlı siparişlerde NULL';
comment on column public.orders.tax_calculation_snapshot is 'Sipariş anındaki KDV hesap dökümü (kalemler, oranlar, dahil/hariç, işletme oranı ve kaynağı)';

-- ---------------------------------------------------------------------
-- 6) order_details: kalem bazında KDV dökümü (tarihsel, değiştirilemez)
-- ---------------------------------------------------------------------
create table if not exists public.order_details (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  kdv_rate numeric(5,2) not null check (kdv_rate >= 0 and kdv_rate <= 100),
  subtotal_amount numeric(12,2) not null check (subtotal_amount >= 0),
  tax_amount numeric(12,2) not null check (tax_amount >= 0),
  total_amount numeric(12,2) not null check (total_amount >= 0),
  kdv_included boolean not null default false,
  options jsonb,
  created_at timestamptz not null default now(),
  constraint order_details_sum_check check (round(subtotal_amount + tax_amount, 2) = round(total_amount, 2))
);

create index if not exists order_details_order_idx on public.order_details (order_id);
create index if not exists order_details_business_idx on public.order_details (business_id);

comment on column public.order_details.unit_price is 'Satış birim fiyatı (kdv_included=true ise KDV dahil, değilse KDV hariç)';
comment on column public.order_details.subtotal_amount is 'Kalem matrahı (KDV hariç)';
comment on column public.order_details.tax_amount is 'Kalem KDV tutarı';
comment on column public.order_details.total_amount is 'Kalem genel toplamı (KDV dahil)';

alter table public.order_details enable row level security;

-- Okuma: yönetici, işletme personeli veya siparişin sahibi müşteri.
-- Yazma politikası YOKTUR: yalnızca security definer dv_create_order yazabilir.
drop policy if exists order_details_select on public.order_details;
create policy order_details_select on public.order_details
  for select to authenticated using (
    public.is_admin()
    or public.is_business_member(business_id)
    or exists (
      select 1 from public.orders o
      where o.id = order_details.order_id and o.customer_id = auth.uid()
    )
  );

revoke all on table public.order_details from anon;
grant select on table public.order_details to authenticated;

-- Tarihsel KDV verisi değiştirilemez: UPDATE her zaman, DELETE doğrudan çağrıda engellenir.
-- FK cascade (sipariş/işletme silme) ve dv_purge (dv.allow_detail_delete) istisnadır.
create or replace function public.dv_order_details_immutable()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'order_details kayıtları değiştirilemez (geçmiş KDV verisi korunur).' using errcode = '42501';
  end if;
  if tg_op = 'DELETE'
     and pg_trigger_depth() <= 1
     and coalesce(current_setting('dv.allow_detail_delete', true), '') <> 'on' then
    raise exception 'order_details kayıtları silinemez (geçmiş KDV verisi korunur).' using errcode = '42501';
  end if;
  return old;
end $$;

drop trigger if exists order_details_immutable on public.order_details;
create trigger order_details_immutable
  before update or delete on public.order_details
  for each row execute function public.dv_order_details_immutable();

-- ---------------------------------------------------------------------
-- 7) Atomik sipariş oluşturma: orders + order_details tek işlem
--    Tutarlar SUNUCUDA (placeOrder) hesaplanır; burada kalem/başlık tutarlılığı
--    doğrulanır ve herhangi bir hata tüm işlemi geri alır (kısmi sipariş yok).
-- ---------------------------------------------------------------------
create or replace function public.dv_create_order(p_order jsonb, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_business uuid;
  v_customer uuid;
  v_row public.orders%rowtype;
  v_item jsonb;
  v_sum_sub numeric(12,2) := 0;
  v_sum_tax numeric(12,2) := 0;
  v_sum_total numeric(12,2) := 0;
  v_count integer := 0;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '42501';
  end if;
  if p_order is null or jsonb_typeof(p_order) <> 'object' then
    raise exception 'INVALID_ORDER';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_ORDER';
  end if;

  v_business := (p_order->>'business_id')::uuid;
  v_customer := coalesce(nullif(p_order->>'customer_id', '')::uuid, v_uid);
  if v_customer <> v_uid and not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.businesses b where b.id = v_business and b.suspended_at is null) then
    raise exception 'BUSINESS_NOT_FOUND';
  end if;

  insert into public.orders (
    business_id, customer_id, customer_name, customer_phone, customer_district, address, note, items,
    total_cents, subtotal_cents, discount_cents, kdv_cents, campaign_title,
    payment_method, delivery_type, reserved_at, source, status,
    subtotal_amount, tax_amount, total_amount, kdv_rate, tax_calculation_snapshot
  ) values (
    v_business, v_customer,
    left(coalesce(p_order->>'customer_name', ''), 80),
    left(coalesce(p_order->>'customer_phone', ''), 20),
    nullif(left(coalesce(p_order->>'customer_district', ''), 80), ''),
    nullif(left(coalesce(p_order->>'address', ''), 300), ''),
    nullif(left(coalesce(p_order->>'note', ''), 300), ''),
    coalesce(p_order->'items', '[]'::jsonb),
    coalesce((p_order->>'total_cents')::integer, 0),
    coalesce((p_order->>'subtotal_cents')::integer, 0),
    coalesce((p_order->>'discount_cents')::integer, 0),
    coalesce((p_order->>'kdv_cents')::integer, 0),
    nullif(p_order->>'campaign_title', ''),
    coalesce(nullif(p_order->>'payment_method', ''), 'CASH_DOOR'),
    coalesce(nullif(p_order->>'delivery_type', ''), 'GEL_AL'),
    nullif(p_order->>'reserved_at', '')::timestamptz,
    coalesce(nullif(p_order->>'source', ''), 'WEB'),
    'NEW',
    nullif(p_order->>'subtotal_amount', '')::numeric(12,2),
    nullif(p_order->>'tax_amount', '')::numeric(12,2),
    nullif(p_order->>'total_amount', '')::numeric(12,2),
    nullif(p_order->>'kdv_rate', '')::numeric(5,2),
    p_order->'tax_calculation_snapshot'
  ) returning * into v_row;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if coalesce((v_item->>'quantity')::integer, 0) < 1 then
      raise exception 'INVALID_ORDER_ITEM';
    end if;
    if coalesce((v_item->>'unit_price')::numeric, -1) < 0 then
      raise exception 'INVALID_ORDER_ITEM';
    end if;
    if coalesce((v_item->>'kdv_rate')::numeric, -1) < 0 or coalesce((v_item->>'kdv_rate')::numeric, -1) > 100 then
      raise exception 'INVALID_KDV_RATE';
    end if;
    if coalesce((v_item->>'subtotal_amount')::numeric, -1) < 0
       or coalesce((v_item->>'tax_amount')::numeric, -1) < 0
       or coalesce((v_item->>'total_amount')::numeric, -1) < 0 then
      raise exception 'INVALID_ORDER_AMOUNT';
    end if;
    if round((v_item->>'subtotal_amount')::numeric + (v_item->>'tax_amount')::numeric, 2)
       <> round((v_item->>'total_amount')::numeric, 2) then
      raise exception 'ORDER_LINE_MISMATCH';
    end if;

    insert into public.order_details (
      order_id, business_id, product_id, product_name, quantity, unit_price,
      kdv_rate, subtotal_amount, tax_amount, total_amount, kdv_included, options
    ) values (
      v_row.id, v_business, nullif(v_item->>'product_id', '')::uuid,
      left(coalesce(v_item->>'product_name', ''), 200),
      (v_item->>'quantity')::integer,
      (v_item->>'unit_price')::numeric(12,2),
      (v_item->>'kdv_rate')::numeric(5,2),
      (v_item->>'subtotal_amount')::numeric(12,2),
      (v_item->>'tax_amount')::numeric(12,2),
      (v_item->>'total_amount')::numeric(12,2),
      coalesce((v_item->>'kdv_included')::boolean, false),
      nullif(v_item->'options', 'null'::jsonb)
    );

    v_sum_sub := v_sum_sub + (v_item->>'subtotal_amount')::numeric(12,2);
    v_sum_tax := v_sum_tax + (v_item->>'tax_amount')::numeric(12,2);
    v_sum_total := v_sum_total + (v_item->>'total_amount')::numeric(12,2);
    v_count := v_count + 1;
  end loop;

  -- Sunucu tutarlılık kontrolü: başlık tutarları kalem toplamlarıyla aynı olmalı.
  if v_row.subtotal_amount is distinct from v_sum_sub
     or v_row.tax_amount is distinct from v_sum_tax
     or v_row.total_amount is distinct from v_sum_total
     or v_row.total_cents <> round(v_sum_total * 100)::integer then
    raise exception 'ORDER_TOTAL_MISMATCH';
  end if;

  return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'total_cents', v_row.total_cents, 'details', v_count);
exception when others then
  -- Herhangi bir adım hata verirse işlem geri alınır: yarım sipariş kalmaz.
  raise;
end $$;

revoke all on function public.dv_create_order(jsonb, jsonb) from public, anon;
grant execute on function public.dv_create_order(jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 8) dv_purge: sipariş/işletme silme akışında order_details temizliğine izin ver
--    (fonksiyonun geri kalanı 20261230000001 ile aynıdır)
-- ---------------------------------------------------------------------
create or replace function public.dv_purge(p_tbl regclass, p_ids text[], p_depth int default 0)
returns void language plpgsql security definer set search_path = public as $$
declare f record; child text[]; has_id boolean;
begin
  if p_depth > 6 or coalesce(array_length(p_ids, 1), 0) = 0 then return; end if;
  if coalesce(current_setting('dv.allow_detail_delete', true), '') <> 'on' then
    perform set_config('dv.allow_detail_delete', 'on', true);
  end if;
  for f in
    select c.conrelid::regclass as tbl, a.attname as col, a.attnotnull as required
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = p_tbl and array_length(c.conkey, 1) = 1 and c.conrelid <> p_tbl
  loop
    -- İçe aktarma adayı silinmez; bağ koparılır. Dolaylı ve boş bırakılabilir bağlar da boşaltılır.
    if f.tbl::text ~ 'import_candidates$' or (p_depth > 0 and not f.required) then
      execute format('update %s set %I = null where %I::text = any($1)', f.tbl, f.col, f.col) using p_ids;
    else
      select exists (select 1 from pg_attribute where attrelid = f.tbl and attname = 'id' and not attisdropped) into has_id;
      if has_id then
        execute format('select array_agg(id::text) from %s where %I::text = any($1)', f.tbl, f.col) into child using p_ids;
        perform public.dv_purge(f.tbl, child, p_depth + 1);
      end if;
      execute format('delete from %s where %I::text = any($1)', f.tbl, f.col) using p_ids;
    end if;
  end loop;
end $$;
revoke all on function public.dv_purge(regclass, text[], int) from public, anon, authenticated;
