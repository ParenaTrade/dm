import { sql } from "drizzle-orm";
import { db } from "@/db";
import { clientIp } from "@/lib/http";

export type RateResult = { ok: boolean; retryAfter: number; count: number };

/**
 * Postgres tabanlı, serverless uyumlu sabit pencere sayacı.
 * Bellek içi sayaç kullanılmaz (Vercel'de örnekler arası paylaşılmaz).
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<RateResult> {
  const result = await db.execute<{ count: number; retry: number }>(sql`
    insert into rate_limits (key, count, window_start)
    values (${key}, 1, now())
    on conflict (key) do update set
      count = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds}) then 1 else rate_limits.count + 1 end,
      window_start = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds}) then now() else rate_limits.window_start end
    returning count,
      greatest(1, ceil(extract(epoch from (window_start + make_interval(secs => ${windowSeconds}) - now()))))::int as retry
  `);
  const row = result.rows[0];
  const count = Number(row?.count ?? 1);
  return { ok: count <= limit, retryAfter: Number(row?.retry ?? windowSeconds), count };
}

export async function resetRateLimit(key: string): Promise<void> {
  await db.execute(sql`delete from rate_limits where key = ${key}`);
}

function envInt(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Varsayılan sınırlar (env ile ayarlanabilir). [limit, pencere saniye] */
export const LIMITS = {
  login: () => [envInt("RL_LOGIN_MAX", 5), envInt("RL_LOGIN_WINDOW", 900)] as const,
  loginIp: () => [envInt("RL_LOGIN_IP_MAX", 30), envInt("RL_LOGIN_WINDOW", 900)] as const,
  signup: () => [envInt("RL_SIGNUP_MAX", 5), 3600] as const,
  resend: () => [envInt("RL_RESEND_MAX", 3), 3600] as const,
  forgot: () => [envInt("RL_FORGOT_MAX", 3), 3600] as const,
  order: () => [envInt("RL_ORDER_MAX", 10), 3600] as const,
  support: () => [envInt("RL_SUPPORT_MAX", 5), 3600] as const,
  transfer: () => [envInt("RL_TRANSFER_MAX", 5), 3600] as const,
  notice: () => [envInt("RL_NOTICE_MAX", 20), 3600] as const,
};

/** Sınır aşıldıysa 429 yanıtı döner, aksi hâlde null. */
export async function enforce(
  request: Request,
  name: keyof typeof LIMITS,
  subject?: string,
): Promise<Response | null> {
  const [limit, windowSeconds] = LIMITS[name]();
  const ip = clientIp(request);
  const key = `${name}:${subject ?? ip}`;
  const result = await rateLimit(key, limit, windowSeconds);
  if (result.ok) return null;
  return Response.json(
    { ok: false, error: "Çok fazla deneme yaptın. Lütfen biraz sonra tekrar dene.", retryAfter: result.retryAfter },
    { status: 429, headers: { "Retry-After": String(result.retryAfter) } },
  );
}
