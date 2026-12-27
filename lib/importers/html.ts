/**
 * Saf yardımcılar (ağ/sunucu bağımlılığı yok → self-test edilebilir).
 */
import { isIP } from "node:net";

export function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:");
}

/** robots.txt: `User-agent: *` (veya botumuz) için Disallow kuralları. Okunamazsa izin verilir. */
export function robotsAllows(robotsTxt: string, path: string): boolean {
  const lines = robotsTxt.split(/\r?\n/).map((l) => l.replace(/#.*/, "").trim()).filter(Boolean);
  let applies = false;
  let sawAgent = false;
  const dis: string[] = [];
  const allow: string[] = [];
  for (const l of lines) {
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(l);
    if (!m) continue;
    const k = m[1].toLowerCase();
    const v = m[2].trim();
    if (k === "user-agent") {
      if (!sawAgent) applies = false;
      sawAgent = true;
      if (v === "*" || /dampingvar/i.test(v)) applies = true;
    } else {
      sawAgent = false;
      if (!applies) continue;
      if (k === "disallow" && v) dis.push(v);
      if (k === "allow" && v) allow.push(v);
    }
  }
  const longest = (rules: string[]) => rules.filter((r) => path.startsWith(r.replace(/\*$/, ""))).sort((a, b) => b.length - a.length)[0];
  const d = longest(dis);
  if (!d) return true;
  const a = longest(allow);
  return Boolean(a && a.length >= d.length);
}

function abs(base: URL, v: string | undefined | null): string | null {
  if (!v) return null;
  try {
    const u = new URL(v.trim(), base);
    return /^https?:$/.test(u.protocol) ? u.toString().slice(0, 500) : null;
  } catch {
    return null;
  }
}

/** HTML'den görsel bağlantıları: og:image, twitter:image, JSON-LD image/logo. */
export function extractImageUrls(html: string, base: URL): string[] {
  const out: string[] = [];
  const add = (v: string | null) => { if (v && !out.includes(v)) out.push(v); };
  const metaRe = /<meta\b[^>]*>/gi;
  for (const tag of html.slice(0, 400_000).match(metaRe) ?? []) {
    const prop = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const content = /content\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (prop === "og:image" || prop === "og:image:url" || prop === "og:image:secure_url" || prop === "twitter:image") add(abs(base, content));
  }
  const ldRe = /<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = ldRe.exec(html.slice(0, 600_000)))) {
    try {
      const walk = (n: unknown) => {
        if (Array.isArray(n)) return n.forEach(walk);
        if (n && typeof n === "object") {
          const o = n as Record<string, unknown>;
          for (const k of ["image", "photo", "logo"]) {
            const v = o[k];
            if (typeof v === "string") add(abs(base, v));
            else if (Array.isArray(v)) v.forEach((x) => (typeof x === "string" ? add(abs(base, x)) : x && typeof x === "object" && add(abs(base, String((x as Record<string, unknown>).url ?? "")))));
            else if (v && typeof v === "object") add(abs(base, String((v as Record<string, unknown>).url ?? "")));
          }
          Object.values(o).forEach((x) => typeof x === "object" && walk(x));
        }
      };
      walk(JSON.parse(m[1]));
    } catch { /* bozuk JSON-LD yok sayılır */ }
  }
  return out.slice(0, 5);
}

