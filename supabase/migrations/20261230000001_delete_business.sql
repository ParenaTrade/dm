-- Bağlı kayıtları yabancı anahtar zincirini izleyerek siler.
create or replace function public.dv_purge(p_tbl regclass, p_ids text[], p_depth int default 0)
returns void language plpgsql security definer set search_path = public as $$
declare f record; child text[]; has_id boolean;
begin
  if p_depth > 6 or coalesce(array_length(p_ids, 1), 0) = 0 then return; end if;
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

create or replace function public.admin_delete_business(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'yetkisiz'; end if;
  -- Muhasebe kayıtları olan işletme silinmez (yasal saklama); askıya alın.
  if exists (select 1 from public.invoices where business_id = p_id)
     or exists (select 1 from public.billing_entries where business_id = p_id) then
    raise exception 'Fatura veya cari kaydı olan işletme silinemez; askıya alın.';
  end if;
  update public.import_candidates set status = 'NEW' where business_id = p_id;
  perform public.dv_purge('public.businesses'::regclass, array[p_id::text]);
  delete from public.businesses where id = p_id;
end $$;
revoke all on function public.admin_delete_business(uuid) from public, anon;
grant execute on function public.admin_delete_business(uuid) to authenticated;

-- Ürünü olup menü kategorisi boş kalan işletmeler için kategorileri üret.
insert into public.menu_categories (business_id, name)
select distinct p.business_id, coalesce(nullif(btrim(p.category), ''), 'Menü') from public.products p
where not exists (select 1 from public.menu_categories m where m.business_id = p.business_id)
on conflict do nothing;
insert into public.menu_category_items (category_id, product_id)
select m.id, p.id from public.products p
join public.menu_categories m on m.business_id = p.business_id and m.name = coalesce(nullif(btrim(p.category), ''), 'Menü')
where not exists (select 1 from public.menu_category_items i where i.product_id = p.id)
on conflict do nothing;
