import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { is } from "drizzle-orm";
import * as schema from "../src/db/schema";

const files = process.argv.slice(2);
const strip = (t: string) => t.replace('create extension if not exists "pgcrypto";', "");
const db = new PGlite();
await db.exec(`create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$; create publication supabase_realtime;`);
for (const f of files) await db.exec(strip(readFileSync(f, "utf8")));
// Tekrar çalıştırma (idempotent) testi
for (const f of files) await db.exec(strip(readFileSync(f, "utf8")));
console.log("SQL dosyaları iki kez çalıştı:", files.join(", "));

const norm = (t: string) => ({ uuid: "uuid", text: "text", integer: "integer", boolean: "boolean", "timestamp with time zone": "timestamp with time zone", jsonb: "jsonb" } as Record<string,string>)[t] ?? t;
let problems = 0;
const bad = (m: string) => { problems++; console.log("  ❌", m); };

const tables = Object.values(schema).filter((v): v is PgTable => is(v, PgTable));
console.log(`Drizzle'da ${tables.length} tablo var.`);
for (const t of tables) {
  const cfg = getTableConfig(t);
  console.log(`\n▶ ${cfg.name}`);
  const cols = (await db.query<any>(`select column_name, data_type, udt_name, is_nullable, column_default from information_schema.columns where table_schema='public' and table_name=$1`, [cfg.name])).rows;
  if (!cols.length) { bad("SQL'de tablo YOK"); continue; }
  const byName = new Map(cols.map((c: any) => [c.column_name, c]));
  for (const c of cfg.columns) {
    const s: any = byName.get(c.name);
    if (!s) { bad(`sütun eksik: ${c.name}`); continue; }
    const type = norm(c.getSQLType());
    const sqlType = s.data_type === "ARRAY" ? `${s.udt_name.replace(/^_/, "")}[]` : norm(s.data_type);
    if (sqlType !== type) bad(`${c.name}: tip farkı drizzle=${type} sql=${s.data_type}`);
    const sqlNotNull = s.is_nullable === "NO";
    if (c.notNull !== sqlNotNull && !c.primary) bad(`${c.name}: not null farkı drizzle=${c.notNull} sql=${sqlNotNull}`);
    if (c.hasDefault && !s.column_default) bad(`${c.name}: drizzle'da varsayılan var, SQL'de yok`);
    if (!c.hasDefault && s.column_default) bad(`${c.name}: SQL'de varsayılan var, drizzle'da yok (${s.column_default})`);
  }
  const drizzleCols = new Set(cfg.columns.map((c) => c.name));
  for (const n of byName.keys()) if (!drizzleCols.has(n as string)) bad(`SQL'de fazla sütun: ${n}`);
  // indeksler
  const idx = (await db.query<any>(`select indexname, indexdef from pg_indexes where schemaname='public' and tablename=$1`, [cfg.name])).rows;
  for (const i of cfg.indexes) {
    const name = i.config.name; const found = idx.find((x: any) => x.indexname === name);
    if (!found) bad(`indeks eksik: ${name}`);
    else if (!!i.config.unique !== /UNIQUE/i.test(found.indexdef)) bad(`indeks unique farkı: ${name}`);
  }
  // yabancı anahtarlar
  const fks = (await db.query<any>(`select kcu.column_name, ccu.table_name ft, rc.delete_rule from information_schema.referential_constraints rc join information_schema.key_column_usage kcu on kcu.constraint_name=rc.constraint_name join information_schema.constraint_column_usage ccu on ccu.constraint_name=rc.constraint_name where kcu.table_name=$1`, [cfg.name])).rows;
  for (const fk of cfg.foreignKeys) {
    const r = fk.reference(); const col = r.columns[0].name; const ft = getTableConfig(r.foreignTable).name;
    const want = (fk.onDelete ?? "no action").replace(" ", " ").toUpperCase();
    const f = fks.find((x: any) => x.column_name === col);
    if (!f) bad(`yabancı anahtar eksik: ${col} → ${ft}`);
    else if (f.ft !== ft || f.delete_rule.toUpperCase() !== want) bad(`yabancı anahtar farkı ${col}: sql=${f.ft}/${f.delete_rule} drizzle=${ft}/${want}`);
  }
  if (!problems) console.log("  ✅ uyumlu");
}
const sqlTables = (await db.query<any>(`select table_name from information_schema.tables where table_schema='public'`)).rows.map((r:any)=>r.table_name);
const dn = new Set(tables.map((t) => getTableConfig(t).name));
for (const n of sqlTables) if (!dn.has(n)) bad(`SQL'de fazla tablo: ${n}`);
console.log(`\nSONUÇ: ${problems === 0 ? "✅ TAM UYUMLU" : "❌ " + problems + " sorun"}`);
