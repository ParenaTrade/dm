import { sql } from "drizzle-orm";
import { db, getDbInfo } from "@/db";
import { checkSupabaseRest, getSupabaseStatus } from "@/lib/supabase";
import { engineBaseUrl } from "@/lib/game-sessions";

export const dynamic = "force-dynamic";

/** Sistem durumu (TikBox altyapısı): veritabanı, Supabase, tablo sayıları, oyun motoru. */
export async function GET() {
  try {
    await db.execute(sql`select 1`);
    const supabase = getSupabaseStatus();
    const rest = supabase.url ? await checkSupabaseRest() : { ok: false, error: "Supabase yapılandırılmamış" };
    const tables = await db.execute<{ t: string }>(
      sql`select to_regclass('public.game_sessions') is not null as has_sessions, to_regclass('public.orders') is not null as has_orders`,
    );
    const flags = tables.rows[0] as unknown as { has_sessions: boolean; has_orders: boolean } | undefined;
    const info = getDbInfo();

    return Response.json({
      ok: true,
      service: "tikbox",
      database: "connected",
      db: { provider: info.provider, ssl: info.ssl, pooler: info.pooler, via: info.via },
      migrations: { paymentsEmail: Boolean(flags?.has_orders), gameSessions: Boolean(flags?.has_sessions) },
      engine: { configured: Boolean(engineBaseUrl()) },
      supabase: { ...supabase, rest },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "Veritabanı erişilemedi" },
      { status: 500 },
    );
  }
}
