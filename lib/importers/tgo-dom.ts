import type { CheerioAPI } from "cheerio";
import type { TgoMenu, TgoMenuItem } from "./tgo";

type Draft = { cat: string; name: string; description: string; prices: number[]; imageUrl: string | null };

/** Yedek okuyucu: gömülü veri yoksa menüyü sayfanın görünen HTML'inden okur (h3 kategori, h6 ürün, "… TL" fiyat). */
export function parseTgoDom($: CheerioAPI): TgoMenu {
  const map = new Map<string, TgoMenuItem[]>();
  let cat = "", img: string | null = null, item: Draft | null = null, number = "";
  const flush = () => {
    if (item && item.cat && item.prices.length) {
      // Birden çok fiyat varsa sonuncusu geçerli (indirimli) fiyattır.
      const list = map.get(item.cat) ?? [];
      list.push({ name: item.name, description: item.description || null, price: item.prices[item.prices.length - 1], imageUrl: item.imageUrl, active: true } as TgoMenuItem);
      map.set(item.cat, list);
    }
    item = null;
  };
  type Node = { type: string; name?: string; data?: string; attribs?: Record<string, string>; children?: Node[] };
  const walk = (n: Node) => {
    if (n.type === "script" || n.type === "style") return;
    const tag = n.name;
    if (tag === "footer") return;
    if (tag === "h3" || tag === "h6") {
      const text = $(n as never).text().trim();
      flush();
      if (tag === "h3") cat = text === "Kategoriler" || text === "Sepet" ? "" : text;
      else if (text) { item = { cat, name: text, description: "", prices: [], imageUrl: img }; img = null; }
      return;
    }
    if (tag === "img" && n.attribs?.alt === "menu") { flush(); img = n.attribs.src?.startsWith("https://") ? n.attribs.src : null; return; }
    if (n.type === "text" && item) {
      const t = (n.data ?? "").trim();
      if (!t) return;
      const price = (t === "TL" ? `${number} TL` : t).match(/^(\d{1,3}(?:\.\d{3})*|\d+)(,\d{1,2})?\s*TL$/);
      if (price) item.prices.push(Number(price[1].replace(/\./g, "") + (price[2]?.replace(",", ".") ?? "")));
      else if (/^[\d.,]+$/.test(t)) number = t;
      else if (!item.description && !item.prices.length && t.length > 3 && !/beğenildi|değerlendirme|sepete ekle/i.test(t)) item.description = t;
    }
    n.children?.forEach(walk);
  };
  $("body").toArray().forEach((b) => walk(b as unknown as Node));
  flush();
  const categories = [...map].map(([name, products]) => ({ name, products }));
  return { categories, productCount: new Set(categories.flatMap((c) => c.products.map((p) => `${p.name}|${p.price}`))).size };
}
