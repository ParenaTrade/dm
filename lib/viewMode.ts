/**
 * Anasayfa görünüm sözleşmesi — TEK KAYNAK.
 * Saf fonksiyonlar: next/headers, Supabase veya React içe aktarmaz; sunucu, istemci ve testler ortak kullanır.
 *
 * Kural (müşteri deneyimi revizyonu):
 *   DampingVar'a giren HERKES (misafir, müşteri, işletme, yönetici) varsayılan olarak MÜŞTERİ görünümü görür.
 *   Oturum rolü görünüm modunu DEĞİŞTİRMEZ; işletme yönetimi yalnızca /panel ve ilgili yönetim rotalarındadır.
 *   Eski `?mod=isletme` bağlantıları müşteri görünümüne geri döner (bkz. isLegacyBusinessMode).
 *
 * Bu dosya yetki KARARI değildir; yetkilendirme middleware + lib/roles.ts tarafından ayrıca uygulanır.
 */

export const MODE_PARAM = "mod";

export const VIEW_MODES = ["musteri", "isletme"] as const;
export type ViewMode = (typeof VIEW_MODES)[number];

export const DEFAULT_VIEW_MODE: ViewMode = "musteri";

/** Parametreden mod okur (geçersizse null). Yalnızca eski bağlantı tespiti için kullanılır. */
export function parseMode(v: unknown): ViewMode | null {
  const raw = Array.isArray(v) ? v[0] : v;
  if (typeof raw !== "string") return null;
  const s = raw.trim().toLowerCase();
  return (VIEW_MODES as readonly string[]).includes(s) ? (s as ViewMode) : null;
}

/** Eski `?mod=isletme` parametresi: genel ziyaretçi deneyiminde müşteri görünümüne dönülür. */
export function isLegacyBusinessMode(v: unknown): boolean {
  if (Array.isArray(v)) return v.some((x) => isLegacyBusinessMode(x));
  return parseMode(v) === "isletme";
}

/**
 * Görünüm her zaman müşteridir. `param` ve `role` yalnızca geriye uyumluluk için kabul edilir;
 * hiçbiri modu değiştirmez (işletme hesabıyla giriş ana sayfayı işletme moduna çevirmez).
 */
export function resolveViewMode(_input?: { param?: unknown; role?: unknown }): ViewMode {
  return DEFAULT_VIEW_MODE;
}

/** URL'de eski `?mod=isletme` varsa müşteri görünümüne temiz URL ile dönülür. */
export function legacyModeRedirectPath(search: string | URLSearchParams): string | null {
  const p = new URLSearchParams(typeof search === "string" ? search : search.toString());
  if (!isLegacyBusinessMode(p.get(MODE_PARAM))) return null;
  p.delete(MODE_PARAM);
  const qs = p.toString();
  return qs ? `/?${qs}` : "/";
}
