-- DampingVar — Müşteri deneyimi revizyonu: konum hiyerarşisi (Ülke → İl → İlçe → Semt → Mahalle).
-- Geriye uyumludur: mevcut kayıtların verisi değiştirilmez, yeni kolonlar NULL kalır.
-- ÖNEMLİ: Bu kolonlara veri UYDURULMAZ; yalnızca işletme sahibi/doğrulanmış kaynak gerçek semt-mahalle bilgisi girerse dolar.

alter table public.businesses add column if not exists quarter text;
alter table public.businesses add column if not exists neighborhood text;

alter table public.businesses drop constraint if exists businesses_quarter_len_chk;
alter table public.businesses
  add constraint businesses_quarter_len_chk check (quarter is null or char_length(quarter) <= 80);

alter table public.businesses drop constraint if exists businesses_neighborhood_len_chk;
alter table public.businesses
  add constraint businesses_neighborhood_len_chk check (neighborhood is null or char_length(neighborhood) <= 80);

create index if not exists businesses_location_idx on public.businesses (country, city, district);

comment on column public.businesses.quarter is
  'Semt (ilçe altı). Yalnızca gerçek adres verisiyle doldurulur; girilmemişse NULL kalır ve filtrelerde görünmez.';
comment on column public.businesses.neighborhood is
  'Mahalle (semt altı). Yalnızca gerçek adres verisiyle doldurulur; girilmemişse NULL kalır ve filtrelerde görünmez.';
