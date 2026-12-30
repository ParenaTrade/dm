/**
 * FAZ 13 — Sektörel KDV self-test (ağ/DB gerektirmez; saf mantık + migration/eylem statik kontrolleri).
 *
 *   npx tsx scripts/kdv-selftest.ts
 * veya:
 *   npx tsc --outDir .tmp-kdv --module commonjs --moduleResolution node --target es2022 --skipLibCheck --strict --esModuleInterop scripts/kdv-selftest.ts
 *   node .tmp-kdv/scripts/kdv-selftest.js
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  KDV_POLICY_SEED,
  businessRateOrFallback,
  centsToAmount,
  computeLineTax,
  findCategoryRate,
  isValidKdvRate,
  normalizeCategoryKey,
  normalizeSectorKey,
  planBusinessKdvOnImport,
  planImportedProductKdv,
  resolveImportKdvRate,
  resolveProductKdvRate,
} from "../lib/kdv";
import { buildOrderTaxPayload, computeTotals, type OrderAmountPayload, type OrderDetailPayload, type PriceItem } from "../lib/order-price";
import {
  buildOrderKdvReport,
  extractOrderTax,
  isExcludedOrderStatus,
  kdvReportRange,
  type KdvReportOrder,
} from "../lib/kdv-report";
import { parseProductCsv, parseProductXml, planImportedProducts, resolveImportedProductsKdv } from "../lib/importers/product-import";
import { IMPORT_CATEGORIES, categoryOf } from "../lib/importers/osm";

/* ------------------------------------------------------------------ */
/* Altyapı                                                             */
/* ------------------------------------------------------------------ */

function findRoot(): string {
  let dir = resolve(__dirname);
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(dir, "supabase", "migrations", "20261230000002_kdv_sector_tax.sql"))) return dir;
    dir = dirname(dir);
  }
  return process.cwd();
}
const ROOT = findRoot();
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
const MIGRATION = read("supabase/migrations/20261230000002_kdv_sector_tax.sql");
const SERVICE = read("lib/importers/service.ts");
const ORDER_SUBMIT = read("lib/order-submit.ts");
const ACTIONS = read("lib/data/supabase-actions.ts");
const ADMIN_ROUTE = read("app/api/admin/route.ts");
const MENU_CART = read("components/MenuCart.tsx");

const NOW = "2026-12-30T10:00:00.000Z";

type Scenario = { no: number; title: string; checks: number; fails: number };
const results: Scenario[] = [];
let cur: Scenario | null = null;
let totalFails = 0;

function scenario(no: number, title: string) {
  cur = { no, title, checks: 0, fails: 0 };
  results.push(cur);
  console.log(`\n#${no} ${title}`);
}
function ok(name: string, cond: boolean) {
  if (cur) cur.checks++;
  if (!cond) {
    totalFails++;
    if (cur) cur.fails++;
    console.error(`  FAIL ${name}`);
  } else {
    console.log(`  ok   ${name}`);
  }
}
function eq(name: string, got: unknown, want: unknown) {
  if (cur) cur.checks++;
  const good = JSON.stringify(got) === JSON.stringify(want);
  if (!good) {
    totalFails++;
    if (cur) cur.fails++;
    console.error(`  FAIL ${name}\n       got:  ${JSON.stringify(got)}\n       want: ${JSON.stringify(want)}`);
  } else {
    console.log(`  ok   ${name}`);
  }
}

const toCents = (amount: string) => Math.round(Number(amount) * 100);
const sumDetails = (details: OrderDetailPayload[], key: "subtotal_amount" | "tax_amount" | "total_amount") =>
  details.reduce((s, d) => s + toCents(d[key]), 0);

const A: PriceItem = { name: "A", qty: 1, unitPriceCents: 10000, kdvRate: 10, kdvIncluded: false, productId: "p-a" };
const B: PriceItem = { name: "B", qty: 1, unitPriceCents: 10000, kdvRate: 20, kdvIncluded: false, productId: "p-b" };

/** Başlık = Σ kalem değişmezini doğrular (dv_create_order aynı kuralı DB'de uygular). */
function assertHeaderConsistency(name: string, amounts: OrderAmountPayload, details: OrderDetailPayload[]) {
  eq(`${name}: subtotal_amount = Σ kalem matrahı`, toCents(amounts.subtotal_amount), sumDetails(details, "subtotal_amount"));
  eq(`${name}: tax_amount = Σ kalem KDV'si`, toCents(amounts.tax_amount), sumDetails(details, "tax_amount"));
  eq(`${name}: total_amount = Σ kalem toplamı`, toCents(amounts.total_amount), sumDetails(details, "total_amount"));
  eq(`${name}: matrah + KDV = toplam`, toCents(amounts.subtotal_amount) + toCents(amounts.tax_amount), toCents(amounts.total_amount));
}

/* ------------------------------------------------------------------ *
 * #1 Restoran içe aktarma → businesses.kdv_rate güncellenir
 * ------------------------------------------------------------------ */
scenario(1, "Restoran içe aktarma → sektör oranı işletmeye yazılır (yeni + mevcut)");
ok("OSM 'restaurant' → kategori restoran", categoryOf({ amenity: "restaurant" }) === "restoran");
eq("ImportCategory restoran → sektör", IMPORT_CATEGORIES.restoran.sector, "restoran");
{
  const r = resolveImportKdvRate({ sectorKey: IMPORT_CATEGORIES.restoran.sector, category: "Restoran / Fast food", policies: KDV_POLICY_SEED });
  eq("restoran politika çözümü (%10, tahmini değil tablodan)", { matched: r.matched, rate: r.rate, needsReview: r.needsReview }, { matched: true, rate: 10, needsReview: false });
  const p = planBusinessKdvOnImport({ existing: null, sectorKey: "restaurant", category: "Fast food", policies: KDV_POLICY_SEED, now: NOW });
  eq("yeni işletme planı", { rate: p.kdvRate, source: p.kdvRateSource, needs: p.kdvNeedsReview, changed: p.changed, reason: p.reason }, { rate: 10, source: "sector_default", needs: false, changed: true, reason: "new_sector_default" });
  eq("kdv_verified_at atanır", p.kdvVerifiedAt, NOW);

  const ex = planBusinessKdvOnImport({
    existing: { kdvRate: 18, kdvRateSource: "sector_default", kdvVerifiedAt: "2025-01-01T00:00:00.000Z" },
    sectorKey: "restoran", category: "Restoran", policies: KDV_POLICY_SEED, now: NOW,
  });
  eq("mevcut sektör-varsayılanlı işletme yeni orana çekilir (yeni kayıt açılmaz)", { rate: ex.kdvRate, source: ex.kdvRateSource, changed: ex.changed, reason: ex.reason }, { rate: 10, source: "sector_default", changed: true, reason: "updated_sector_default" });

  const same = planBusinessKdvOnImport({
    existing: { kdvRate: 10, kdvRateSource: "sector_default", kdvVerifiedAt: "2026-06-01T00:00:00.000Z" },
    sectorKey: "restoran", policies: KDV_POLICY_SEED, now: NOW,
  });
  eq("aynı oran → gereksiz yazma yok", { changed: same.changed, reason: same.reason, verified: same.kdvVerifiedAt }, { changed: false, reason: "unchanged", verified: "2026-06-01T00:00:00.000Z" });
}
ok("service.ts yeni işletmeye kdv_rate/kdv_rate_source/kdv_verified_at/kdv_needs_review yazar", /kdv_rate:\s*kdvPlan!\.kdvRate/.test(SERVICE) && /kdv_rate_source:\s*kdvPlan!\.kdvRateSource/.test(SERVICE) && /kdv_verified_at:\s*kdvPlan!\.kdvVerifiedAt/.test(SERVICE) && /kdv_needs_review:\s*kdvPlan!\.kdvNeedsReview/.test(SERVICE));
ok("service.ts mevcut işletmeyi günceller (plan değiştiyse) — kopya oluşturmaz", /if \(kdvPlan\.changed\)/.test(SERVICE) && /from\("businesses"\)\s*\.update\(upd\)/.test(SERVICE));
ok("service.ts politikaları kdv_rate_policies tablosundan okur", /from\("kdv_rate_policies"\)/.test(SERVICE) && /loadKdvPolicies/.test(SERVICE));
{
  const up = planBusinessKdvOnImport({ existing: null, sectorKey: "restoran", policies: [{ sectorKey: "restoran", category: "", rate: 18, active: true }], now: NOW });
  eq("mevzuat değişince (politika %18) yeni aktarım %18 atar", up.kdvRate, 18);
  const up2 = resolveImportKdvRate({ sectorKey: "restoran", policies: [{ sectorKey: "restoran", category: "", rate: 18, active: true }] });
  eq("pasif olmayan politika çözümü", up2.rate, 18);
  const off = resolveImportKdvRate({ sectorKey: "restoran", policies: [{ sectorKey: "restoran", category: "", rate: 18, active: false }] });
  eq("pasif politika kullanılmaz → inceleme", { matched: off.matched, rate: off.rate, needs: off.needsReview }, { matched: false, rate: null, needs: true });
}

/* ------------------------------------------------------------------ *
 * #2 Kafe
 * ------------------------------------------------------------------ */
scenario(2, "Kafe içe aktarma → kafe sektör oranı");
ok("OSM 'cafe' → kategori kafe", categoryOf({ amenity: "cafe" }) === "kafe");
eq("ImportCategory kafe → sektör", IMPORT_CATEGORIES.kafe.sector, "kafe");
eq("'cafe' → kanonik 'kafe'", normalizeSectorKey("cafe"), "kafe");
{
  const p = planBusinessKdvOnImport({ existing: null, sectorKey: "kafe", category: "Kahveci", policies: KDV_POLICY_SEED, now: NOW });
  eq("kafe yeni işletme planı", { rate: p.kdvRate, source: p.kdvRateSource, needs: p.kdvNeedsReview, reason: p.reason }, { rate: 10, source: "sector_default", needs: false, reason: "new_sector_default" });
}

/* ------------------------------------------------------------------ *
 * #3 Pastane / fırın
 * ------------------------------------------------------------------ */
scenario(3, "Pastane (fırın) içe aktarma → pastane sektör oranı");
ok("OSM 'bakery' → kategori firin", categoryOf({ shop: "bakery" }) === "firin");
eq("ImportCategory firin → sektör pastane", IMPORT_CATEGORIES.firin.sector, "pastane");
eq("ImportCategory pastane → sektör pastane", IMPORT_CATEGORIES.pastane.sector, "pastane");
eq("'bakery' → kanonik 'pastane'", normalizeSectorKey("bakery"), "pastane");
eq("'fırın' → kanonik 'pastane'", normalizeSectorKey("fırın"), "pastane");
{
  const p = planBusinessKdvOnImport({ existing: null, sectorKey: "bakery", category: "Unlu mamul", policies: KDV_POLICY_SEED, now: NOW });
  eq("pastane yeni işletme planı", { rate: p.kdvRate, source: p.kdvRateSource, needs: p.kdvNeedsReview, reason: p.reason }, { rate: 10, source: "sector_default", needs: false, reason: "new_sector_default" });
}
for (const seed of KDV_POLICY_SEED) {
  const needle = `('${seed.sectorKey}', '${seed.category}', ${seed.rate},`;
  ok(`migration başlangıç satırı ${seed.sectorKey}/${seed.category || "(varsayılan)"} = %${seed.rate}`, MIGRATION.includes(needle));
}

/* ------------------------------------------------------------------ *
 * #4 Manuel KDV sonraki içe aktarmada korunur + bilinmeyen sektör
 * ------------------------------------------------------------------ */
scenario(4, "Manuel/yönetici KDV oranı yeniden içe aktarmada ezilmez; bilinmeyen sektöre oran atanmaz");
{
  const man = planBusinessKdvOnImport({ existing: { kdvRate: 8, kdvRateSource: "manual", kdvVerifiedAt: "2026-03-01T00:00:00.000Z" }, sectorKey: "restoran", category: "Restoran", policies: KDV_POLICY_SEED, now: NOW });
  eq("manuel oran korunur", { rate: man.kdvRate, source: man.kdvRateSource, changed: man.changed, reason: man.reason, needs: man.kdvNeedsReview }, { rate: 8, source: "manual", changed: false, reason: "kept_manual", needs: false });
  eq("manuel doğrulama zamanı korunur", man.kdvVerifiedAt, "2026-03-01T00:00:00.000Z");

  const adm = planBusinessKdvOnImport({ existing: { kdvRate: 18, kdvRateSource: "admin", kdvVerifiedAt: "2026-02-01T00:00:00.000Z" }, sectorKey: "kafe", policies: KDV_POLICY_SEED, now: NOW });
  eq("yönetici oranı korunur", { rate: adm.kdvRate, source: adm.kdvRateSource, changed: adm.changed, reason: adm.reason }, { rate: 18, source: "admin", changed: false, reason: "kept_admin" });

  const unk = planBusinessKdvOnImport({ existing: null, sectorKey: "kuafor", category: "Kuaför", policies: KDV_POLICY_SEED, now: NOW });
  eq("bilinmeyen sektör → oran atanmaz, inceleme işareti", { rate: unk.kdvRate, needs: unk.kdvNeedsReview, verified: unk.kdvVerifiedAt, reason: unk.reason }, { rate: null, needs: true, verified: null, reason: "new_needs_review" });
  const unk2 = planBusinessKdvOnImport({ existing: { kdvRate: null, kdvRateSource: "manual", kdvNeedsReview: true }, sectorKey: "kuafor", policies: KDV_POLICY_SEED, now: NOW });
  eq("inceleme bekleyen mevcut işletme tekrar aktarımda oran almaz", { rate: unk2.kdvRate, changed: unk2.changed, reason: unk2.reason }, { rate: null, changed: false, reason: "unchanged_needs_review" });
  const unk3 = planBusinessKdvOnImport({ existing: { kdvRate: null, kdvRateSource: "manual", kdvNeedsReview: true }, sectorKey: "restoran", policies: KDV_POLICY_SEED, now: NOW });
  eq("oranı hiç atanmamış işletme sektörü eşleşince varsayılan oranı alır", { rate: unk3.kdvRate, source: unk3.kdvRateSource, needs: unk3.kdvNeedsReview, changed: unk3.changed, reason: unk3.reason }, { rate: 10, source: "sector_default", needs: false, changed: true, reason: "updated_sector_default" });
  ok("service.ts inceleme gereğini denetim kaydına yazar", /KDV_MANUAL_REVIEW_REQUIRED/.test(SERVICE));
  ok("service.ts sektör varsayılanı güncellemesini denetim kaydına yazar", /KDV_RATE_UPDATED/.test(SERVICE));
}

/* ------------------------------------------------------------------ *
 * #5 Yeni ürün işletme oranını devralır; ürün override'ı korunur
 * ------------------------------------------------------------------ */
scenario(5, "Yeni ürün işletme KDV oranını devralır; ürün özel oranı ezilmez");
{
  eq("ürün oranı yok → işletme oranı", planImportedProductKdv({ businessKdvRate: 10 }), { kdvRate: 10, kdvIncluded: false, source: "business_default" });
  eq("ürün oranı var → override korunur", planImportedProductKdv({ businessKdvRate: 10, productRate: 20, productIncluded: true }), { kdvRate: 20, kdvIncluded: true, source: "product_override" });
  eq("resolveProductKdvRate(override)", resolveProductKdvRate(20, 10), 20);
  eq("resolveProductKdvRate(varsayılan)", resolveProductKdvRate(null, 10), 10);
  eq("resolveProductKdvRate(undefined)", resolveProductKdvRate(undefined, 20), 20);
  ok("service.ts ürünlere KDV oranını yazar (menü fiyatı KDV dahil kabul edilir)", /row\.kdv_rate\s*=\s*productKdv/.test(SERVICE) && /row\.kdv_included\s*=\s*true/.test(SERVICE));
  ok("service.ts ürün planını işletme oranından türetir", /planImportedProductKdv\(\{ businessKdvRate: bizKdvRate, productIncluded: true \}\)/.test(SERVICE));
}

/* ------------------------------------------------------------------ *
 * #6 XML / CSV / tablo ürün içe aktarma
 * ------------------------------------------------------------------ */
scenario(6, "XML (ve CSV/Excel satırı) ürün içe aktarma → doğru KDV oranı");
{
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<menu>
  <product>
    <name>Mercimek Çorbası</name>
    <price>100,50</price>
    <category>Çorba</category>
    <description>Sıcak servis</description>
  </product>
  <product>
    <name>Ev Şarabı</name>
    <price>250</price>
    <category>Alkollü</category>
    <kdvRate>%20</kdvRate>
    <kdvIncluded>evet</kdvIncluded>
  </product>
  <item>
    <name>Fiyatsız Ürün</name>
    <price></price>
  </item>
</menu>`;
  const rows = parseProductXml(xml);
  eq("XML: 3 blok ayrıştırıldı", rows.length, 3);
  const planned = resolveImportedProductsKdv({ format: "xml", payload: xml, businessKdvRate: 10 });
  eq("XML: fiyatsız satır atlanır (tahmini fiyat yok)", planned.length, 2);
  eq("XML: ürün 1 işletme oranını devralır (%10), fiyat korunur", { name: planned[0].name, priceCents: planned[0].priceCents, kdvRate: planned[0].kdvRate, source: planned[0].kdvSource, included: planned[0].kdvIncluded }, { name: "Mercimek Çorbası", priceCents: 10050, kdvRate: 10, source: "business_default", included: false });
  eq("XML: ürün 2 özel oranı (%20) + KDV dahil korunur", { name: planned[1].name, priceCents: planned[1].priceCents, kdvRate: planned[1].kdvRate, source: planned[1].kdvSource, included: planned[1].kdvIncluded }, { name: "Ev Şarabı", priceCents: 25000, kdvRate: 20, source: "product_override", included: true });

  const csv = "Ürün Adı;Fiyat;Kategori;KDV;KDV Dahil\r\nÇay;1.234,56;İçecek;;hayır\r\nTatlı;80;Tatlı;10;evet\r\n";
  const rowsCsv = parseProductCsv(csv);
  eq("CSV: 2 satır", rowsCsv.length, 2);
  const plannedCsv = resolveImportedProductsKdv({ format: "csv", payload: csv, businessKdvRate: 10 });
  eq("CSV: Çay (boş KDV) → işletme oranı, binlik ayırıcı doğru", { priceCents: plannedCsv[0].priceCents, kdvRate: plannedCsv[0].kdvRate, source: plannedCsv[0].kdvSource, included: plannedCsv[0].kdvIncluded }, { priceCents: 123456, kdvRate: 10, source: "business_default", included: false });
  eq("CSV: Tatlı (KDV 10) → override + dahil", { priceCents: plannedCsv[1].priceCents, kdvRate: plannedCsv[1].kdvRate, source: plannedCsv[1].kdvSource, included: plannedCsv[1].kdvIncluded }, { priceCents: 8000, kdvRate: 10, source: "product_override", included: true });

  const rowsExcel = planImportedProducts({
    businessKdvRate: 20,
    rows: [
      { name: "Kola", price: 50, kdvRate: 10 },
      { name: "Su", price: "10,00" },
      { name: "Kola", price: 50, kdvRate: 10 },
    ],
  });
  eq("Excel satırları: tekrar eden satır atlanır", rowsExcel.length, 2);
  eq("Excel: Kola override %10", { rate: rowsExcel[0].kdvRate, source: rowsExcel[0].kdvSource, cents: rowsExcel[0].priceCents }, { rate: 10, source: "product_override", cents: 5000 });
  eq("Excel: Su işletme oranı %20", { rate: rowsExcel[1].kdvRate, source: rowsExcel[1].kdvSource, cents: rowsExcel[1].priceCents }, { rate: 20, source: "business_default", cents: 1000 });

  const noBiz = planImportedProducts({ businessKdvRate: null, rows: [{ name: "Kola", price: 50, kdvRate: 10 }, { name: "Su", price: 10 }] });
  eq("işletme oranı yokken: ürün override'ı korunur, diğeri incelemeye düşer", noBiz.map((p) => [p.kdvRate, p.kdvSource]), [[10, "product_override"], [null, "needs_review"]]);
}

/* ------------------------------------------------------------------ *
 * #7 Karma oranlı sepet
 * ------------------------------------------------------------------ */
scenario(7, "Karma oranlı sepet: matrah / KDV / genel toplam (kuruş hassasiyetli)");
{
  const t = computeTotals({ items: [A, B], businessKdvRate: 10, campaign: null });
  eq("A %10 + B %20 (hariç): satırlar", t.lines.map((l) => [l.kdvRate, l.matrahCents, l.taxCents, l.totalCents]), [[10, 10000, 1000, 11000], [20, 10000, 2000, 12000]]);
  eq("MATRAH 200,00 / KDV 30,00 / GENEL TOPLAM 230,00", [t.matrahCents, t.taxCents, t.kdvCents, t.totalCents], [20000, 3000, 3000, 23000]);
  eq("NUMERIC metinleri", [centsToAmount(t.matrahCents), centsToAmount(t.taxCents), centsToAmount(t.totalCents)], ["200.00", "30.00", "230.00"]);
  eq("karma oranda tek oran alanı null", t.kdvRate, null);

  const inc10 = computeLineTax({ unitPriceCents: 11000, qty: 1, rate: 10, included: true });
  eq("KDV dahil %10 110,00 → matrah 100 / KDV 10 / toplam 110", [inc10.matrahCents, inc10.taxCents, inc10.totalCents], [10000, 1000, 11000]);
  const inc20 = computeLineTax({ unitPriceCents: 12000, qty: 1, rate: 20, included: true });
  eq("KDV dahil %20 120,00 → matrah 100 / KDV 20 / toplam 120", [inc20.matrahCents, inc20.taxCents, inc20.totalCents], [10000, 2000, 12000]);
  const inc550 = computeLineTax({ unitPriceCents: 55000, qty: 1, rate: 10, included: true });
  eq("menü fiyatı 550 TL KDV dahil %10 → matrah 500 / KDV 50 / satış tutarı 550", [centsToAmount(inc550.matrahCents), centsToAmount(inc550.taxCents), centsToAmount(inc550.totalCents)], ["500.00", "50.00", "550.00"]);
  const exc500 = computeLineTax({ unitPriceCents: 50000, qty: 1, rate: 10, included: false });
  eq("menü fiyatı 500 TL KDV hariç %10 → +KDV = 50 / toplam 550", [centsToAmount(exc500.matrahCents), centsToAmount(exc500.taxCents), centsToAmount(exc500.totalCents)], ["500.00", "50.00", "550.00"]);
  const cart550 = computeTotals({ items: [{ name: "Dürüm", qty: 1, unitPriceCents: 55000, kdvRate: 10, kdvIncluded: true }], businessKdvRate: 10, campaign: null });
  eq("KDV dahil ürün sepette toplamı büyütmez (550 kalır)", [cart550.matrahCents, cart550.taxCents, cart550.totalCents, cart550.lines[0].kdvIncluded], [50000, 5000, 55000, true]);

  const mixed = computeTotals({ items: [A, { name: "C", qty: 1, unitPriceCents: 12000, kdvRate: 20, kdvIncluded: true, productId: "p-c" }], businessKdvRate: 10, campaign: null });
  eq("hariç A + dahil C aynı sepette", [mixed.matrahCents, mixed.taxCents, mixed.totalCents], [20000, 3000, 23000]);

  const fb = computeTotals({ items: [{ name: "D", qty: 1, unitPriceCents: 10000, kdvRate: null }], businessKdvRate: 10, campaign: null });
  eq("ürün oranı boş → işletme varsayılanı", [fb.lines[0].kdvRate, fb.taxCents], [10, 1000]);
  eq("işletme oranı yoksa eski yedek (%20) işaretlenir", businessRateOrFallback(null), { rate: 20, fallback: true });
  eq("işletme oranı varsa yedek kullanılmaz", businessRateOrFallback(10), { rate: 10, fallback: false });

  const odd = computeLineTax({ unitPriceCents: 12345, qty: 3, rate: 10, included: false });
  eq("kuruş yuvarlama (370,35 × %10 → KDV 37,04)", [odd.matrahCents, odd.taxCents, odd.totalCents], [37035, 3704, 40739]);
  ok("tüm çıktılar tam sayı kuruş", [odd.matrahCents, odd.taxCents, odd.totalCents, t.matrahCents, t.taxCents, t.totalCents, inc20.matrahCents, inc20.taxCents].every(Number.isInteger));
  eq("kuruş → NUMERIC metni (kayan nokta artığı yok)", [centsToAmount(999999), centsToAmount(5), centsToAmount(0), centsToAmount(1010)], ["9999.99", "0.05", "0.00", "10.10"]);
}

/* ------------------------------------------------------------------ *
 * #8 Adet değişimi
 * ------------------------------------------------------------------ */
scenario(8, "Adet değişimi toplamları anında yeniden hesaplar");
{
  const t1 = computeTotals({ items: [A, B], businessKdvRate: 10, campaign: null });
  const t2 = computeTotals({ items: [{ ...A, qty: 2 }, B], businessKdvRate: 10, campaign: null });
  eq("A adet 1→2: A satırı", [t2.lines[0].qty, t2.lines[0].matrahCents, t2.lines[0].taxCents, t2.lines[0].totalCents], [2, 20000, 2000, 22000]);
  eq("toplamlar güncellenir (300 / 40 / 340)", [t2.matrahCents, t2.taxCents, t2.totalCents], [30000, 4000, 34000]);
  ok("önceki hesap nesnesi değişmez (saf fonksiyon)", [t1.matrahCents, t1.taxCents, t1.totalCents].join(",") === "20000,3000,23000");

  const t3 = computeTotals({ items: [{ ...A, qty: 3 }], businessKdvRate: 10, campaign: null });
  eq("tek kalem A×3: 300 / 30 / 330, tek oran %10", [t3.matrahCents, t3.taxCents, t3.totalCents, t3.kdvRate], [30000, 3000, 33000, 10]);

  const disc = computeTotals({ items: [A, B], businessKdvRate: 10, campaign: { title: "Müdavim %10", discountPercent: 10 } });
  eq("kampanya indirimi (%10) matrahtan düşer, KDV indirim sonrası hesaplanır", [disc.discountCents, disc.matrahCents, disc.taxCents, disc.totalCents], [2000, 18000, 2700, 20700]);
  eq("indirim oransal dağıtıldı", disc.lines.map((l) => l.discountShareCents), [1000, 1000]);

  const oddDisc = computeTotals({ items: [A, B], businessKdvRate: 10, campaign: { title: "Tek tutar", discountAmountCents: 101 } });
  eq("küsuratlı indirim: paylar toplamı = indirim (artık son satırda)", [oddDisc.discountCents, oddDisc.lines.reduce((s, l) => s + l.discountShareCents, 0), oddDisc.lines[1].discountShareCents], [101, 101, 50]);
  eq("küsuratlı indirim toplamı", [oddDisc.matrahCents, oddDisc.taxCents, oddDisc.totalCents], [19899, 2985, 22884]);
  eq("dahil fiyatlı kalemde indirim toplamı düşürür", computeLineTax({ unitPriceCents: 11000, qty: 1, rate: 10, included: true, discountCents: 1100 }), { grossMatrahCents: 10000, matrahCents: 9000, taxCents: 900, totalCents: 9900 });
  ok("MenuCart anlık dökümü computeTotals + işletme oranı ile hesaplar", /computeTotals\(/.test(MENU_CART) && /businessRateOrFallback\(business\.kdvRate\)/.test(MENU_CART) && /Genel Toplam/.test(MENU_CART) && /kdvIncluded:\s*p\.kdvIncluded === true/.test(MENU_CART));
  ok("site sayfası ürünlerde kdvIncluded bayrağını MenuCart'a geçirir", /kdvIncluded:\s*p\.kdvIncluded === true/.test(read("app/site/[key]/page.tsx")));
  ok("sepet satırında KDV oranı, birim fiyat, adet × tutar ve matrah+KDV+satış tutarı gösterilir", /KDV: \{rateText\}/.test(MENU_CART) && /Birim Fiyat:/.test(MENU_CART) && /adet × /.test(MENU_CART) && /Matrah: \{price\(t\.matrahCents\)\} \+ KDV: \{price\(t\.taxCents\)\} : Satış Tutarı: \{price\(t\.totalCents\)\}/.test(MENU_CART) && /text-positive/.test(MENU_CART));
  ok("yeni ürün formu KDV dahil varsayılanıyla açılır (menü fiyatı dahil)", /kdvIncluded: true \}\);/.test(read("components/business.tsx")));
}

/* ------------------------------------------------------------------ *
 * #9 Kalem silme
 * ------------------------------------------------------------------ */
scenario(9, "Kalem silme toplamları yeniden hesaplar");
{
  const del = computeTotals({ items: [B], businessKdvRate: 10, campaign: null });
  eq("yalnız B (%20) kaldı: 100 / 20 / 120, tek oran %20", [del.matrahCents, del.taxCents, del.totalCents, del.kdvRate], [10000, 2000, 12000, 20]);
  const empty = computeTotals({ items: [], businessKdvRate: 10, campaign: null });
  eq("boş sepet: 0 / 0 / 0, oran null", [empty.matrahCents, empty.taxCents, empty.totalCents, empty.kdvRate, empty.lines.length], [0, 0, 0, null, 0]);
  const afterDelDiscount = computeTotals({ items: [{ ...A, qty: 2 }], businessKdvRate: 10, campaign: { title: "İndirim", discountPercent: 10 } });
  eq("silme + kampanya: 200 → %10 indirim → matrah 180, KDV 18, toplam 198", [afterDelDiscount.discountCents, afterDelDiscount.matrahCents, afterDelDiscount.taxCents, afterDelDiscount.totalCents], [2000, 18000, 1800, 19800]);
}

/* ------------------------------------------------------------------ *
 * #10 Sipariş (orders) alanları
 * ------------------------------------------------------------------ */
scenario(10, "Sipariş kaydı: subtotal_amount / tax_amount / total_amount / kdv_rate / snapshot");
{
  const t = computeTotals({ items: [A, B], businessKdvRate: 10, campaign: null });
  const pay = buildOrderTaxPayload(t, { businessKdvRate: 10, businessKdvSource: "sector_default", sectorKey: "restoran", campaign: null, now: NOW });
  eq("karma sipariş tutarları", [pay.amounts.subtotal_amount, pay.amounts.tax_amount, pay.amounts.total_amount, pay.amounts.kdv_rate], ["200.00", "30.00", "230.00", null]);
  const snap = pay.amounts.tax_calculation_snapshot as { version: number; matrahCents: number; taxCents: number; totalCents: number; lines: unknown[]; businessKdvRate: number; businessKdvRateSource: string; sectorKey: string; computedAt: string };
  eq("snapshot içeriği (geriye dönük hesaplama kaynağı)", { v: snap.version, m: snap.matrahCents, t: snap.taxCents, g: snap.totalCents, lines: snap.lines.length, biz: snap.businessKdvRate, src: snap.businessKdvRateSource, sec: snap.sectorKey, at: snap.computedAt }, { v: 1, m: 20000, t: 3000, g: 23000, lines: 2, biz: 10, src: "sector_default", sec: "restoran", at: NOW });

  const single = buildOrderTaxPayload(computeTotals({ items: [{ ...A, qty: 3 }], businessKdvRate: 10, campaign: null }), { businessKdvRate: 10, businessKdvSource: "sector_default", now: NOW });
  eq("tek oranlı sipariş: kdv_rate '10.00'", [single.amounts.subtotal_amount, single.amounts.tax_amount, single.amounts.total_amount, single.amounts.kdv_rate], ["300.00", "30.00", "330.00", "10.00"]);

  const disc = computeTotals({ items: [A, B], businessKdvRate: 10, campaign: { title: "Müdavim %10", discountPercent: 10 } });
  const discPay = buildOrderTaxPayload(disc, { businessKdvRate: 10, businessKdvSource: "sector_default", campaign: { title: "Müdavim %10", discountPercent: 10 }, now: NOW });
  eq("indirimli sipariş: tutarlar indirim sonrası", [discPay.amounts.subtotal_amount, discPay.amounts.tax_amount, discPay.amounts.total_amount], ["180.00", "27.00", "207.00"]);
  assertHeaderConsistency("karma", pay.amounts, pay.details);
  assertHeaderConsistency("tek", single.amounts, single.details);
  assertHeaderConsistency("indirimli", discPay.amounts, discPay.details);
}
ok("migration: orders KDV kolonları (NUMERIC(12,2)/(5,2) + JSONB)", /subtotal_amount numeric\(12,2\)/.test(MIGRATION) && /tax_amount numeric\(12,2\)/.test(MIGRATION) && /total_amount numeric\(12,2\)/.test(MIGRATION) && /kdv_rate numeric\(5,2\)/.test(MIGRATION) && /tax_calculation_snapshot jsonb/.test(MIGRATION));
ok("order-submit sunucuda hesaplar (computeTotals + buildOrderTaxPayload)", /computeTotals\(/.test(ORDER_SUBMIT) && /buildOrderTaxPayload\(/.test(ORDER_SUBMIT) && /businessRateOrFallback\(/.test(ORDER_SUBMIT));
ok("order-submit ürünlerden kdv_rate/kdv_included okur", /kdv_rate, kdv_included/.test(ORDER_SUBMIT) && /kdvIncluded:\s*p\.kdv_included === true/.test(ORDER_SUBMIT));

/* ------------------------------------------------------------------ *
 * #11 order_details kalem KDV'si
 * ------------------------------------------------------------------ */
scenario(11, "order_details: kalem başına birim fiyat, adet, oran, matrah, KDV, toplam, dahil bayrağı");
{
  const t = computeTotals({ items: [A, B], businessKdvRate: 10, campaign: null });
  const pay = buildOrderTaxPayload(t, { businessKdvRate: 10, now: NOW });
  eq("kalem sayısı", pay.details.length, 2);
  eq("kalem A (%10, hariç)", pay.details[0], { product_id: "p-a", product_name: "A", quantity: 1, unit_price: "100.00", kdv_rate: "10.00", subtotal_amount: "100.00", tax_amount: "10.00", total_amount: "110.00", kdv_included: false });
  eq("kalem B (%20, hariç)", pay.details[1], { product_id: "p-b", product_name: "B", quantity: 1, unit_price: "100.00", kdv_rate: "20.00", subtotal_amount: "100.00", tax_amount: "20.00", total_amount: "120.00", kdv_included: false });

  const incT = computeTotals({ items: [{ name: "C", qty: 2, unitPriceCents: 12000, kdvRate: 20, kdvIncluded: true, productId: "p-c", options: [{ name: "Şekersiz", wanted: true }] }], businessKdvRate: 10, campaign: null });
  const incPay = buildOrderTaxPayload(incT, { businessKdvRate: 10, now: NOW });
  eq("KDV dahil kalem: birim fiyat dahil, matrah ayrıştırılmış, kdv_included=true", incPay.details[0], { product_id: "p-c", product_name: "C", quantity: 2, unit_price: "120.00", kdv_rate: "20.00", subtotal_amount: "200.00", tax_amount: "40.00", total_amount: "240.00", kdv_included: true, options: [{ name: "Şekersiz", wanted: true }] });
  eq("dahil kalemli sipariş başlığı", [incPay.amounts.subtotal_amount, incPay.amounts.tax_amount, incPay.amounts.total_amount, incPay.amounts.kdv_rate], ["200.00", "40.00", "240.00", "20.00"]);
}
ok("migration: order_details kolonları + toplam tutarlılık CHECK'i", /create table if not exists public\.order_details/.test(MIGRATION) && /product_name/.test(MIGRATION) && /kdv_included boolean/.test(MIGRATION) && /order_details_sum_check/.test(MIGRATION) && /round\(subtotal_amount \+ tax_amount, 2\) = round\(total_amount, 2\)/.test(MIGRATION));
ok("dv_create_order kalemleri JSON'dan order_details'a yazar", /insert into public\.order_details/.test(MIGRATION) && /v_item->>'kdv_included'/.test(MIGRATION));

/* ------------------------------------------------------------------ *
 * #12 Geçmiş sipariş: işletme oranı sonradan değişse de bozulmaz
 * ------------------------------------------------------------------ */
scenario(12, "İşletme oranı sonradan değişince eski sipariş/KDV verisi değişmez");
{
  const t = computeTotals({ items: [A, B], businessKdvRate: 10, campaign: null });
  const pay = buildOrderTaxPayload(t, { businessKdvRate: 10, businessKdvSource: "sector_default", sectorKey: "restoran", now: NOW });
  const stored: KdvReportOrder = {
    id: "o-1", status: "COMPLETED", createdAt: NOW,
    totalCents: t.totalCents, subtotalCents: t.subtotalCents, discountCents: t.discountCents, kdvCents: t.kdvCents, kdvRate: t.kdvRate,
    taxCalculationSnapshot: JSON.parse(JSON.stringify(pay.amounts.tax_calculation_snapshot)),
  };
  const before = JSON.stringify(stored);
  // İşletmenin güncel oranı sonradan %20 yapılsa ve sepet bugünkü kuralla yeniden hesaplansa bile:
  const newRate = 20;
  const todayCart = computeTotals({ items: [{ ...A, kdvRate: newRate }, { ...B, kdvRate: newRate }], businessKdvRate: newRate, campaign: null });
  ok("bugünkü sepet farklı hesaplanır (%20: 200 / 40 / 240)", [todayCart.matrahCents, todayCart.taxCents, todayCart.totalCents].join(",") === "20000,4000,24000");
  const rep = buildOrderKdvReport([stored], { preset: "all" });
  eq("eski sipariş raporda snapshot'ıyla aynı kalır (200 / 30 / 230)", [rep.matrahCents, rep.taxCents, rep.totalCents], [20000, 3000, 23000]);
  eq("kayıtlı sipariş nesnesi mutasyona uğramaz", JSON.stringify(stored), before);
  eq("eski sipariş kalemleri oran bazında korunur", rep.byRate.map((b) => [b.rate, b.matrahCents, b.taxCents]), [[10, 10000, 1000], [20, 10000, 2000]]);

  const legacy: KdvReportOrder = { id: "o-legacy", status: "COMPLETED", createdAt: NOW, totalCents: 11000, subtotalCents: 10000, kdvCents: 1000, kdvRate: 10 };
  const leg = extractOrderTax(legacy);
  eq("snapshot'sız eski sipariş kuruş kolonlarından okunur", [leg.matrahCents, leg.taxCents, leg.totalCents], [10000, 1000, 11000]);
}
ok("order_details değiştirilemez: UPDATE/DELETE trigger'ı", /create trigger order_details_immutable\s+before update or delete on public\.order_details/.test(MIGRATION) && /tg_op = 'UPDATE'[\s\S]{0,200}raise exception/.test(MIGRATION));
ok("dv_purge istisnası GUC ile sınırlı (dv.allow_detail_delete)", /dv\.allow_detail_delete/.test(MIGRATION));
ok("order-submit geçmiş siparişlere UPDATE atan bir kod içermez", !/from\("orders"\)\s*\.update\(/.test(ORDER_SUBMIT) && !/from\("order_details"\)\s*\.update/.test(ORDER_SUBMIT));
ok("KDV raporu geçmişi yeniden hesaplamaz: snapshot'ı öncelikli okur", /extractOrderTax/.test(read("lib/kdv-report.ts")) && /taxCalculationSnapshot/.test(read("lib/kdv-report.ts")));

/* ------------------------------------------------------------------ *
 * #13 Kısmi sipariş engeli
 * ------------------------------------------------------------------ */
scenario(13, "Kısmi sipariş engeli: orders + order_details tek işlem, tutarlılık sunucuda doğrulanır");
{
  const t = computeTotals({ items: [A, B], businessKdvRate: 10, campaign: null });
  const pay = buildOrderTaxPayload(t, { businessKdvRate: 10, now: NOW });
  const disc = computeTotals({ items: [A, B], businessKdvRate: 10, campaign: { title: "Tek", discountAmountCents: 101 } });
  const oddPay = buildOrderTaxPayload(disc, { businessKdvRate: 10, now: NOW });
  assertHeaderConsistency("küsuratlı indirimli", oddPay.amounts, oddPay.details);
}
{
  const fnStart = MIGRATION.indexOf("create or replace function public.dv_create_order");
  const fnEnd = MIGRATION.indexOf("create or replace function public.dv_purge");
  const body = fnStart >= 0 && fnEnd > fnStart ? MIGRATION.slice(fnStart, fnEnd) : "";
  ok("dv_create_order tek fonksiyonda orders + order_details yazar", body.length > 0 && /insert into public\.orders/.test(body) && /insert into public\.order_details/.test(body));
  ok("kalem tutarlılığı: subtotal + tax = total (ORDER_LINE_MISMATCH)", /round\(\(v_item->>'subtotal_amount'\)::numeric \+ \(v_item->>'tax_amount'\)::numeric, 2\)[\s\S]{0,200}ORDER_LINE_MISMATCH/.test(body));
  ok("başlık tutarlılığı: SUM(kalem) = başlık (ORDER_TOTAL_MISMATCH)", /v_sum_sub/.test(body) && /v_row\.subtotal_amount is distinct from v_sum_sub/.test(body) && /raise exception 'ORDER_TOTAL_MISMATCH'/.test(body));
  ok("kuruş kolonu da tutarlılığa dâhil (total_cents = total_amount × 100)", /v_row\.total_cents <> round\(v_sum_total \* 100\)::integer/.test(body));
  ok("herhangi bir hata tüm işlemi geri alır (exception when others then raise)", /exception when others then[\s\S]{0,200}raise;/.test(body));
  ok("güvenilir RPC: security definer + auth.uid zorunlu", /security definer/.test(body) && /v_uid is null/.test(body) && /raise exception 'UNAUTHENTICATED'/.test(body));
  ok("boş sipariş reddedilir (EMPTY_ORDER)", /raise exception 'EMPTY_ORDER'/.test(body) && /jsonb_array_length\(p_items\) = 0/.test(body));
  ok("oran 0..100 dışı reddedilir (INVALID_KDV_RATE)", /raise exception 'INVALID_KDV_RATE'/.test(body));
  ok("order-submit atomik RPC'yi çağırır (dv_create_order)", /rpc\("dv_create_order"/.test(ORDER_SUBMIT) && /p_order:\s*orderRow/.test(ORDER_SUBMIT) && /p_items:\s*taxPayload\.details/.test(ORDER_SUBMIT));
}

/* ------------------------------------------------------------------ *
 * #14 RLS / yetki
 * ------------------------------------------------------------------ */
scenario(14, "RLS ve yetki: yetkisiz erişim engellenir; mevcut politikalar korunur");
{
  const odPolCount = (MIGRATION.match(/create policy \w+ on public\.order_details/g) ?? []).length;
  const odPol = MIGRATION.slice(MIGRATION.indexOf("create policy order_details_select on public.order_details"), MIGRATION.indexOf("revoke all on table public.order_details"));
  ok("order_details: RLS açık", /alter table public\.order_details enable row level security/.test(MIGRATION));
  ok("order_details: yalnız SELECT politikası (yazma politikası yok)", odPolCount === 1 && /for select to authenticated/.test(odPol));
  ok("order_details SELECT: admin / işletme üyesi / sipariş sahibi müşteri", /public\.is_admin\(\)/.test(odPol) && /public\.is_business_member\(business_id\)/.test(odPol) && /o\.customer_id = auth\.uid\(\)/.test(odPol));
  ok("order_details: anon erişimi yok, authenticated yalnız SELECT", /revoke all on table public\.order_details from anon/.test(MIGRATION) && /grant select on table public\.order_details to authenticated/.test(MIGRATION));

  ok("kdv_rate_policies: RLS açık, select herkese açık (okuma)", /alter table public\.kdv_rate_policies enable row level security/.test(MIGRATION) && /create policy kdv_rate_policies_select on public\.kdv_rate_policies\s+for select using \(true\)/.test(MIGRATION));
  ok("kdv_rate_policies: INSERT/UPDATE/DELETE yalnız is_admin()", /create policy kdv_rate_policies_admin_insert on public\.kdv_rate_policies\s+for insert to authenticated with check \(public\.is_admin\(\)\)/.test(MIGRATION) && /create policy kdv_rate_policies_admin_update on public\.kdv_rate_policies\s+for update to authenticated using \(public\.is_admin\(\)\) with check \(public\.is_admin\(\)\)/.test(MIGRATION) && /create policy kdv_rate_policies_admin_delete on public\.kdv_rate_policies\s+for delete to authenticated using \(public\.is_admin\(\)\)/.test(MIGRATION));
  ok("kdv_rate_policies: anon erişimi yok", /revoke all on table public\.kdv_rate_policies from anon/.test(MIGRATION) && /grant select on table public\.kdv_rate_policies to authenticated/.test(MIGRATION));

  ok("dv_create_order: public/anon execute edemez", /revoke all on function public\.dv_create_order\(jsonb, jsonb\) from public, anon/.test(MIGRATION) && /grant execute on function public\.dv_create_order\(jsonb, jsonb\) to authenticated/.test(MIGRATION));
  ok("dv_purge: public/anon/authenticated'dan geri alınmış", /revoke all on function public\.dv_purge\(regclass, text\[\], int\) from public, anon, authenticated/.test(MIGRATION));

  ok("mevcut tabloların RLS'i kapatılmamış / politikaları düşürülmemiş", !/disable row level security/i.test(MIGRATION) && !/drop policy[^;]*on public\.(products|orders|businesses|campaigns)\b/i.test(MIGRATION));

  ok("admin API uç noktası ADMIN rolü doğrular (403)", /admin\.role !== "ADMIN"/.test(ADMIN_ROUTE) && /jsonError\(403/.test(ADMIN_ROUTE));
  ok("KDV politika kaydetme yalnız adminAction içinde (ADMIN denetim kaydı)", /case "kdv_policy_save"/.test(ACTIONS) && /logAudit\(user\.email, "ADMIN", "KDV_POLICY_UPDATED"/.test(ACTIONS));
  ok("KDV politika dağıtımı yalnız sector_default kaynaklı işletmelere uygulanır", /applyToSectorDefault/.test(ACTIONS) && /kdv_rate_source",\s*"sector_default"|eq\("kdv_rate_source",\s*"sector_default"\)/.test(ACTIONS));
  ok("işletme KDV ataması admin kaynaklı işaretlenir + audit", /case "business_kdv_set"/.test(ACTIONS) && /kdv_rate_source\s*[:=]\s*"admin"/.test(ACTIONS) && /"KDV_RATE_ADMIN_SET"/.test(ACTIONS));
  ok("işletme paneli oran değişikliği manual + verified + audit", /"KDV_RATE_CHANGED"/.test(ACTIONS) && /kdv_rate_source\s*[:=]\s*"manual"/.test(ACTIONS) && /kdv_verified_at\s*[:=]\s*new Date/.test(ACTIONS));
  ok("ürün KDV oranı sunucuda 0..100 doğrulanır", /isValidKdvRate/.test(ACTIONS) && /Ürün KDV oranı 0 ile 100 arasında/.test(ACTIONS));
  ok("KDV oranı geçerlilik kuralları", isValidKdvRate(0) && isValidKdvRate(10.5) && !isValidKdvRate(-1) && !isValidKdvRate(101) && !isValidKdvRate(10.555) && !isValidKdvRate("") && !isValidKdvRate(null));
  ok("kategori eşlemesi: alkollü kategori → 'alkollu' (%20 politika)", findCategoryRate("restoran", "Alkollü İçecekler", KDV_POLICY_SEED)?.rate === 20 && normalizeCategoryKey("Sıcak İçecekler") === "sicak_icecekler");
}

/* ------------------------------------------------------------------ *
 * #15 Ek — KDV raporu
 * ------------------------------------------------------------------ */
scenario(15, "Ek: KDV raporu — iptal/ret hariç, oran dağılımı, günlük/haftalık/aylık aralık");
{
  const day = new Date(2026, 11, 30, 12, 0, 0);
  const mk = (id: string, status: string, when: Date, items: PriceItem[]): KdvReportOrder => {
    const t = computeTotals({ items, businessKdvRate: 10, campaign: null });
    const pay = buildOrderTaxPayload(t, { businessKdvRate: 10, now: when.toISOString() });
    return { id, status, createdAt: when.toISOString(), totalCents: t.totalCents, subtotalCents: t.subtotalCents, discountCents: 0, kdvCents: t.kdvCents, kdvRate: t.kdvRate, taxCalculationSnapshot: pay.amounts.tax_calculation_snapshot };
  };
  const oToday = mk("o-today", "COMPLETED", new Date(2026, 11, 30, 9, 0, 0), [A, B]); // 200 / 30 / 230
  const oWeek = mk("o-week", "COMPLETED", new Date(2026, 11, 28, 15, 0, 0), [A]); // 100 / 10 / 110
  const oCancel = mk("o-cancel", "CANCELLED", new Date(2026, 11, 30, 10, 0, 0), [{ ...A, qty: 5 }]); // 500 / 50 / 550 → hariç
  const oReject = mk("o-reject", "REJECTED", new Date(2026, 11, 30, 11, 0, 0), [B]); // 100 / 20 / 120 → hariç
  const oMonth = mk("o-month", "PREPARING", new Date(2026, 11, 3, 10, 0, 0), [{ ...B, qty: 2 }]); // 200 / 40 / 240
  const all = [oToday, oWeek, oCancel, oReject, oMonth];

  eq("dışlanan durumlar", [isExcludedOrderStatus("CANCELLED"), isExcludedOrderStatus("REJECTED"), isExcludedOrderStatus("cancelled"), isExcludedOrderStatus("COMPLETED"), isExcludedOrderStatus("NEW"), isExcludedOrderStatus(null)], [true, true, true, false, false, false]);

  const today = buildOrderKdvReport(all, { preset: "today", now: day });
  eq("günlük: yalnız bugünkü geçerli sipariş", [today.orderCount, today.excludedCount, today.matrahCents, today.taxCents, today.totalCents], [1, 2, 20000, 3000, 23000]);
  const week = buildOrderKdvReport(all, { preset: "week", now: day });
  eq("haftalık: son 7 gün", [week.orderCount, week.excludedCount, week.matrahCents, week.taxCents, week.totalCents], [2, 2, 30000, 4000, 34000]);
  const month = buildOrderKdvReport(all, { preset: "month", now: day });
  eq("aylık: ayın başından itibaren", [month.orderCount, month.excludedCount, month.matrahCents, month.taxCents, month.totalCents], [3, 2, 50000, 8000, 58000]);
  const allRep = buildOrderKdvReport(all, { preset: "all" });
  eq("tümü: aynı geçerli küme", [allRep.orderCount, allRep.excludedCount, allRep.matrahCents, allRep.taxCents, allRep.totalCents], [3, 2, 50000, 8000, 58000]);
  eq("oran dağılımı (haftalık): %10 → %20 sırası", week.byRate.map((b) => [b.rate, b.lineCount, b.matrahCents, b.taxCents, b.totalCents]), [[10, 2, 20000, 2000, 22000], [20, 1, 10000, 2000, 12000]]);
  const onlyCancel = buildOrderKdvReport([oCancel], { preset: "today", now: day });
  eq("iptal edilen sipariş toplamlara girmez (çifte düşme yok)", [onlyCancel.orderCount, onlyCancel.excludedCount, onlyCancel.matrahCents, onlyCancel.taxCents, onlyCancel.totalCents, onlyCancel.byRate.length], [0, 1, 0, 0, 0, 0]);

  const legacyNoRate: KdvReportOrder = { id: "legacy-norate", status: "COMPLETED", createdAt: new Date(2026, 11, 30, 8, 0, 0).toISOString(), totalCents: 10800, kdvCents: 800 };
  const mixedRep = buildOrderKdvReport([oToday, legacyNoRate], { preset: "today", now: day });
  eq("oranı bilinmeyen eski sipariş 'belirtilmemiş' kovasında sonda", mixedRep.byRate.map((b) => b.rate), [10, 20, null]);
  eq("eski sipariş tutarı kuruş kolonlarından türetilir (100 / 8 / 108)", extractOrderTax(legacyNoRate).matrahCents === 10000 && extractOrderTax(legacyNoRate).taxCents === 800 && extractOrderTax(legacyNoRate).totalCents === 10800, true);

  eq("aralık: günlük bugün 00:00'dan başlar", kdvReportRange("today", day).from?.getTime(), new Date(2026, 11, 30, 0, 0, 0).getTime());
  eq("aralık: haftalık 6 gün önce", kdvReportRange("week", day).from?.getTime(), new Date(2026, 11, 24, 0, 0, 0).getTime());
  eq("aralık: aylık ayın 1'i", kdvReportRange("month", day).from?.getTime(), new Date(2026, 11, 1, 0, 0, 0).getTime());
  eq("aralık: tümü sınırsız", kdvReportRange("all", day), { from: null, to: null });
  ok("işletme paneli KDV raporu kartını gösterir", /KdvReportCard/.test(read("components/business.tsx")) && /buildOrderKdvReport/.test(read("components/business.tsx")));
  ok("admin paneli KDV oranları bölümü + eylemleri", /KdvRatesAdmin/.test(read("components/admin.tsx")) && /section === "kdvRates"/.test(read("components/admin.tsx")) && /kdv_policy_save/.test(read("components/admin.tsx")) && /business_kdv_set/.test(read("components/admin.tsx")));
  ok("admin KDV sekmeleri başlığı tanımlı", /kdvRates:/.test(read("components/dashpages.tsx")));
}

/* ------------------------------------------------------------------ */
const failedScenarios = results.filter((r) => r.fails > 0);
console.log("\n=== ÖZET ===");
for (const r of results) {
  console.log(`${r.fails === 0 ? "PASS" : "FAIL"}  #${r.no} ${r.title} (${r.checks - r.fails}/${r.checks})`);
}
console.log(`\nToplam: ${results.length - failedScenarios.length}/${results.length} senaryo geçti, ${totalFails} kontrol başarısız.`);
if (totalFails > 0) process.exit(1);
