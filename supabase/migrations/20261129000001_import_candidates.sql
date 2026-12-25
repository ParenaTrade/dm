-- =============================================================================
-- İŞLETME İÇE AKTARMA (aday listesi) — 29.11.2026
--
--  Ücretsiz, açık kaynaktan (OpenStreetMap / Overpass) toplanan işletmeler ÖNCE bu
--  hazırlık tablosuna düşer. Yönetici listeden seçer; yalnızca seçilenler
--  `businesses` tablosuna yazılır. `businesses`, `orders` ve diğer mevcut tablolara
--  DOKUNULMAZ (kolon eklenmez). İçe aktarılan işletme: doğrulanmamış, sipariş almıyor.
--
--  Lisans notu: OpenStreetMap verisi ODbL ile lisanslıdır → "© OpenStreetMap
--  contributors" atfı gerekir (source + source_url alanları bunun için tutulur).
--  Tekrar çalıştırılabilir (idempotent).
-- =============================================================================
create table if not exists public.import_candidates (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'osm' check (source in ('osm', 'manual')),
  source_id text not null,                       -- örn. node/123456
  source_url text,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  category text not null,                        -- Restoran, Kafe, Market, Pastane, Fırın, Kuruyemiş, Şarküteri
  sector_key text not null default 'market' check (sector_key in ('restoran', 'market', 'magaza', 'hizmet', 'yapi')),
  address text,
  district text,
  city text,
  lat double precision,
  lng double precision,
  phone text,
  website text,
  opening_hours text,
  image_urls text[] not null default '{}',       -- yalnızca bağlantı; dosya kopyalanmaz
  image_source text,                             -- hangi sayfadan alındığı (atıf)
  raw jsonb not null default '{}'::jsonb,        -- kaynak etiketleri
  duplicate_of uuid references public.businesses(id) on delete set null,
  status text not null default 'NEW' check (status in ('NEW', 'SELECTED', 'IMPORTED', 'REJECTED')),
  business_id uuid references public.businesses(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, source_id)
);
create index if not exists import_candidates_status_idx on public.import_candidates (status, created_at desc);
create index if not exists import_candidates_city_idx on public.import_candidates (city, district, category);

alter table public.import_candidates enable row level security;
drop policy if exists import_candidates_admin on public.import_candidates;
create policy import_candidates_admin on public.import_candidates for all
  using (public.is_admin()) with check (public.is_admin());
