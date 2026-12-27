import "server-only";
/**
 * İşletmenin KENDİ web sitesinden görsel BAĞLANTISI çıkarır (og:image / JSON-LD image).
 *  - Dosya indirilmez/kopyalanmaz; yalnızca bağlantı saklanır (kaynak sayfa atfı ile).
 *  - robots.txt kontrol edilir, özel/yerel adreslere gidilmez (SSRF), kısa zaman aşımı.
 *  - İşletme sahibi talep ederse kayıt silinir; görseller sahibine aittir → yayına almadan
 *    önce işletmeden izin alın (panel: kapak görselini işletme yükler).
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { extractImageUrls, isPrivateIp, robotsAllows } from "@/lib/importers/html";

const UA = "DampingVar-Importer/1.0 (+https://www.dampingvar.com.tr)";

/** Yalnızca genel internetteki http(s) adreslerine izin verir. */
export async function assertPublicUrl(raw: string): Promise<URL> {
  const u = new URL(raw);
  if (!/^https?:$/.test(u.protocol)) throw new Error("Yalnızca http/https.");
  if (u.username || u.password) throw new Error("Kimlik bilgili adres yasak.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new Error("Yerel adres yasak.");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error("Özel ağ adresi yasak.");
  return u;
}

async function getText(url: URL, maxBytes: number, timeout = 7000): Promise<{ ok: boolean; text: string; finalUrl: URL }> {
  let cur = url;
  for (let hop = 0; hop < 3; hop++) {
    await assertPublicUrl(cur.toString());
    const res = await fetch(cur, { headers: { "User-Agent": UA, Accept: "text/html,*/*;q=0.5" }, redirect: "manual", signal: AbortSignal.timeout(timeout), cache: "no-store" });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      cur = new URL(res.headers.get("location")!, cur);
      continue;
    }
    if (!res.ok) return { ok: false, text: "", finalUrl: cur };
    const reader = res.body?.getReader();
    if (!reader) return { ok: true, text: await res.text(), finalUrl: cur };
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.length;
    }
    await reader.cancel().catch(() => undefined);
    return { ok: true, text: new TextDecoder().decode(Buffer.concat(chunks.map((c) => Buffer.from(c)))), finalUrl: cur };
  }
  return { ok: false, text: "", finalUrl: cur };
}

/** Bir web sitesinin görsel bağlantıları ([] = bulunamadı/izin yok). */
export async function imagesFromWebsite(website: string): Promise<{ urls: string[]; source: string | null; note?: string }> {
  try {
    const u = await assertPublicUrl(website);
    try {
      const robots = await getText(new URL("/robots.txt", u), 100_000, 4000);
      if (robots.ok && !robotsAllows(robots.text, u.pathname || "/")) return { urls: [], source: null, note: "robots.txt izin vermiyor" };
    } catch { /* robots okunamadı → devam */ }
    const page = await getText(u, 500_000);
    if (!page.ok) return { urls: [], source: null, note: "sayfa açılamadı" };
    const urls = extractImageUrls(page.text, page.finalUrl);
    return { urls, source: urls.length ? page.finalUrl.toString() : null };
  } catch (e) {
    return { urls: [], source: null, note: e instanceof Error ? e.message : "hata" };
  }
}
