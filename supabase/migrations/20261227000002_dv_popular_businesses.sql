-- DampingVar — Popüler işletmeler: yalnızca GERÇEK verilerden sıralama (sahte ziyaret/puan/satış üretilmez).
-- Sıralama: öne çıkan → doğrulanmış → son 30 gün gerçek işletme görüntüleme (analytics_events.kind='business_view')
--           → puan → değerlendirme sayısı → kayıt tarihi.
-- RPC uygulanmamış ortamlarda uygulama aynı puanlamayı görüntüleme sayısı 0 kabul ederek kendi içinde yapar.

create or replace function public.dv_popular_businesses(p_limit integer default 6)
returns jsonb
language sql
security definer
set search_path = public
as $$
  with views as (
    select e.business_id, count(*)::int as n
    from analytics_events e
    where e.kind = 'business_view'
      and e.business_id is not null
      and e.created_at >= now() - interval '30 days'
    group by e.business_id
  ),
  ranked as (
    select b.*, coalesce(v.n, 0)::int as view_count
    from businesses b
    left join views v on v.business_id = b.id
    where b.suspended_at is null
  ),
  top as (
    select *
    from ranked
    order by (featured)::int desc,
             (verified)::int desc,
             view_count desc,
             rating desc,
             review_count desc,
             created_at desc
    limit greatest(1, least(coalesce(p_limit, 6), 24))
  )
  select coalesce(
    jsonb_agg(
      to_jsonb(top)
      order by (top.featured)::int desc,
               (top.verified)::int desc,
               top.view_count desc,
               top.rating desc,
               top.review_count desc,
               top.created_at desc
    ),
    '[]'::jsonb
  )
  from top
$$;

grant execute on function public.dv_popular_businesses(integer) to anon, authenticated;
