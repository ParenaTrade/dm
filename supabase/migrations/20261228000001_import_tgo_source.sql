-- =============================================================================
-- TGO YEMEK KAYNAĞI (ücretsiz restoran/menü toplayıcı) — 28.12.2026
--
--  `import_candidates` tablosuna 'tgo' kaynağını ve menü bilgisini ekler.
--  Mevcut satırlara/verilere dokunulmaz; yalnızca kolon ve kısıt eklenir.
--  Tekrar çalıştırılabilir (idempotent).
-- =============================================================================
alter table public.import_candidates drop constraint if exists import_candidates_source_check;
alter table public.import_candidates
  add constraint import_candidates_source_check check (source in ('osm', 'manual', 'tgo'));

alter table public.import_candidates add column if not exists menu jsonb;
alter table public.import_candidates add column if not exists quarter text;
alter table public.import_candidates add column if not exists neighborhood text;
