/**
 * İstemci IP'si. Yalnızca güvenilir proxy başlıklarına bakılır:
 *  - Vercel: x-vercel-forwarded-for / x-real-ip (platform üzerine yazar)
 *  - TRUST_PROXY=1 ise x-forwarded-for'un İLK değeri
 * Aksi hâlde "unknown" döner (istemcinin gönderdiği başlığa körü körüne güvenilmez).
 */
export function clientIp(request: Request): string {
  const h = request.headers;
  const vercel = h.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercel) return vercel;
  const real = h.get("x-real-ip")?.trim();
  if (real) return real;
  if (process.env.TRUST_PROXY === "1") {
    const xff = h.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (xff) return xff;
  }
  return "unknown";
}

export function jsonError(error: string, status = 400, extra?: Record<string, unknown>) {
  return Response.json({ ok: false, error, ...extra }, { status });
}

export function siteUrl(request?: Request): string {
  const env = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  if (env) return env;
  if (request) {
    try {
      return new URL(request.url).origin;
    } catch {
      /* yoksay */
    }
  }
  return "http://localhost:3000";
}

export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
