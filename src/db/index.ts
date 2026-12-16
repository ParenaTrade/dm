import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";

/**
 * Bağlantı çözümleme (TikBox altyapısı; Vercel + Supabase uyumlu), öncelik sırası:
 *  1) SUPABASE_DB_URL  -> Supabase "Connection string" (pooler önerilir)
 *  2) POSTGRES_URL     -> Vercel/Supabase entegrasyon değişkeni
 *  3) DATABASE_URL     -> yerel geliştirme / genel yedek
 */
const RAW_URL = (process.env.SUPABASE_DB_URL || process.env.POSTGRES_URL || process.env.DATABASE_URL || "").trim();

if (!RAW_URL) {
  throw new Error("Veritabanı bağlantısı bulunamadı. SUPABASE_DB_URL (veya POSTGRES_URL / DATABASE_URL) tanımla.");
}

const parsed = new URL(RAW_URL);

/**
 * SELF_SIGNED_CERT_IN_CHAIN düzeltmesi: `pg`, bağlantı dizesindeki sslmode/sslrootcert gibi parametreleri
 * `ssl` seçeneğinin ÜZERİNE yazar; Supabase pooler'ın verdiği "?sslmode=require&supa=base-pooler.x" bu yüzden
 * 'verify-full' gibi yorumlanıp zincir doğrulamasında patlıyordu. SSL parametrelerini URL'den temizleyip
 * TLS'i yalnızca aşağıdaki `ssl` nesnesinden veriyoruz.
 */
const SSL_QUERY_KEYS = ["sslmode", "ssl", "sslcert", "sslkey", "sslrootcert", "sslcrl", "sslnegotiation", "uselibpqcompat", "supa"];
const hadPgbouncerFlag = /pgbouncer=true/i.test(parsed.search || "");
for (const key of SSL_QUERY_KEYS) parsed.searchParams.delete(key);
parsed.searchParams.delete("pgbouncer");
const CONNECTION_STRING = parsed.toString();
const host = parsed.hostname;
const isSupabase =
  /supabase\.(co|com|net)$/i.test(host) || /pooler\.supabase/i.test(host) || Boolean(process.env.SUPABASE_DB_URL);
const isLocal = host === "localhost" || host === "127.0.0.1" || host === "::1";

/** Yerel dışı her bağlantıda TLS açık; Supabase pooler zinciri Node CA listesinde olmadığından doğrulama kapalı. */
const useSsl = process.env.DATABASE_SSL === "0" ? false : !isLocal;
const sslConfig = useSsl ? { rejectUnauthorized: false } : undefined;
const pooler = parsed.port === "6543" || hadPgbouncerFlag;

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

/** Serverless (Vercel) için küçük havuz: her örnek varsayılan en fazla 3 bağlantı açar. */
const poolConfig: PoolConfig = {
  connectionString: CONNECTION_STRING,
  ssl: sslConfig,
  max: Number(process.env.DATABASE_POOL_MAX ?? (isLocal ? 10 : 3)),
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 12_000,
  ...(pooler ? { statement_timeout: 10_000 } : {}),
  application_name: `tikmax-${isSupabase ? "supabase" : "postgres"}`,
};

export const pool = globalForDb.__arenaNextJsPostgresqlPool ?? new Pool(poolConfig);

if (process.env.NODE_ENV !== "production") {
  globalForDb.__arenaNextJsPostgresqlPool = pool;
}

// Boşta kalan bağlantıdaki hata süreci düşürmesin
pool.on("error", (error) => {
  console.error("[pg pool] beklenmeyen hata:", error.message);
});

export const db = drizzle(pool);

export type DbInfo = {
  provider: "supabase" | "postgres";
  host: string;
  database: string;
  port: string;
  ssl: boolean;
  pooler: boolean;
  via: string;
};

export function getDbInfo(): DbInfo {
  return {
    provider: isSupabase ? "supabase" : "postgres",
    host,
    database: parsed.pathname.replace(/^\//, "") || "-",
    port: parsed.port || "5432",
    ssl: useSsl,
    pooler,
    via: process.env.SUPABASE_DB_URL ? "SUPABASE_DB_URL" : process.env.POSTGRES_URL ? "POSTGRES_URL" : "DATABASE_URL",
  };
}
