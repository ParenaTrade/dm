/**
 * TGO Yemek ayrıştırma self-test (ağ/DB gerektirmez; sentetik fixture):
 *   npx tsx scripts/tgo-selftest.ts
 */
import { buildMenu, parseTgoHtml, parseTgoUrl, splitTrAddress, TgoError } from "../lib/importers/tgo";

let fails = 0;
function eq(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { fails++; console.error(`FAIL ${name}\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`); }
  else console.log(`ok   ${name}`);
}
function throwsStatus(name: string, fn: () => unknown, status: number) {
  try { fn(); fails++; console.error(`FAIL ${name}: hata beklendi`); }
  catch (e) {
    const ok = e instanceof TgoError && e.status === status;
    if (!ok) { fails++; console.error(`FAIL ${name}: beklenen TgoError(${status}), gelen ${e instanceof Error ? e.message : String(e)}`); }
    else console.log(`ok   ${name}`);
  }
}

// --- URL doğrulama / normalleştirme
eq("tam URL", parseTgoUrl("https://tgoyemek.com/restoranlar/128402"), { id: "128402", url: "https://tgoyemek.com/restoranlar/128402" });
eq("www + sorgu + eğik çizgi", parseTgoUrl("https://www.tgoyemek.com/restoranlar/128402/?utm_source=x#menu"), { id: "128402", url: "https://tgoyemek.com/restoranlar/128402" });
eq("şemasız adres", parseTgoUrl("tgoyemek.com/restoranlar/55"), { id: "55", url: "https://tgoyemek.com/restoranlar/55" });
throwsStatus("başka alan adı reddedilir", () => parseTgoUrl("https://example.com/restoranlar/128402"), 400);
throwsStatus("restoran dışı yol reddedilir", () => parseTgoUrl("https://tgoyemek.com/mutfak/128402"), 400);
throwsStatus("boş adres", () => parseTgoUrl("   "), 400);
throwsStatus("javascript şeması", () => parseTgoUrl("javascript:alert(1)"), 400);

// --- adres ayrıştırma (tahmin yok; desen tutmazsa boş)
eq("ilçe/il ayrımı", splitTrAddress("Etiler Tatlıcısı-Çilekli Cad No:5., Beşiktaş/İstanbul"), { district: "Beşiktaş", city: "İstanbul" });
eq("desen yoksa boş", splitTrAddress("Deneme Mahallesi 12. Sokak"), { district: null, city: null });
eq("adres yoksa boş", splitTrAddress(null), { district: null, city: null });

// --- menü: vitrin bölümü atlanır, ürünler tekilleştirilir, eksik alanlar boş kalır
const menu = buildMenu([
  { name: "Bu Restoranın En Sevilenleri", slug: "bu-restoranin-en-sevilenleri", products: [{ id: 101, name: "Brownie", price: { salePrice: 600 }, active: true }] },
  {
    name: "Tatlılar", slug: "tatlilar", products: [
      { id: 101, name: "Brownie", price: { salePrice: 600 }, description: "Çikolatalı", imageUrl: "https://cdn.tgoapps.com/p1.jpg", active: true },
      { id: 101, name: "Brownie", price: { salePrice: 600 }, active: true }, // yinelenen
      { id: 102, name: "Cheesecake", price: { marketPrice: 800, salePrice: 750 }, description: "", imageUrl: "javascript:alert(1)", active: true },
      { id: 103, name: "Eski Ürün", price: { salePrice: 100 }, active: false },
      { id: 104, name: "Fiyatsız", price: {}, active: true },
      { id: 105, name: "", price: { salePrice: 10 }, active: true }, // adsız → atlanır
    ],
  },
  { name: "İçecekler", slug: "icecekler", products: [{ id: 106, name: "Su", price: { salePrice: 45.5 }, active: true }] },
]);
eq("kategoriler (vitrin hariç)", menu.categories.map((c) => c.name), ["Tatlılar", "İçecekler"]);
eq("benzersiz ürün sayısı", menu.productCount, 5);
eq("Tatlılar ürünleri", menu.categories[0].products.map((p) => [p.id, p.name, p.price, p.priceText, p.imageUrl, p.active]), [
  ["101", "Brownie", 600, "600 TL", "https://cdn.tgoapps.com/p1.jpg", true],
  ["102", "Cheesecake", 750, "750 TL", null, true],
  ["103", "Eski Ürün", 100, "100 TL", null, false],
  ["104", "Fiyatsız", null, null, null, true],
]);
eq("İçecek fiyatı ondalıklı", menu.categories[1].products[0].price, 45.5);

// --- sayfa ayrıştırma: JSON-LD + Next.js flight (sentetik)
const info = {
  id: 128402, name: "Test Tatlıcısı", kitchens: [{ name: "Tatlı", id: 8 }], workingHours: "09:00-22:00",
  score: { overall: 4.2, ratingText: "(120+)" }, commentCount: 12, status: "OPEN",
  location: { address: "Deneme Cad. No:1, Kadıköy/İstanbul", neighborhoodName: "Moda", point: "40.98,29.02" },
  imageUrl: "https://cdn.tgoapps.com/a.jpg",
};
const sections = [
  { name: "Bu Restoranın En Sevilenleri", slug: "bu-restoranin-en-sevilenleri", products: [{ id: 101, name: "Brownie", price: { salePrice: 600 }, active: true }] },
  { name: "Tatlılar", slug: "tatlilar", products: [{ id: 101, name: "Brownie", price: { salePrice: 600 }, description: "Çikolatalı", imageUrl: "https://cdn.tgoapps.com/p1.jpg", active: true }] },
];
const ld = {
  "@context": "https://schema.org", "@type": "Restaurant", name: "Test Tatlıcısı",
  address: { "@type": "PostalAddress", streetAddress: "Deneme Cad. No:1, Kadıköy/İstanbul" },
  geo: { latitude: "40.98", longitude: "29.02" }, aggregateRating: { ratingValue: 4.2, ratingCount: 120 },
  openingHoursSpecification: [{ dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], opens: "09:00", closes: "22:00" }],
  servesCuisine: ["Tatlı"], image: ["https://cdn.tgoapps.com/a.jpg"], priceRange: "₺₺",
};
const push = (chunks: string[]) => chunks.map((c) => `<script>self.__next_f.push([1,${JSON.stringify(c + "\n")}])</script>`).join("");
const htmlWithLd = `<html><head><title>Test - TGO</title><meta property="og:image" content="https://cdn.tgoapps.com/a.jpg"/>` +
  `<script type="application/ld+json">${JSON.stringify(ld)}</script></head><body>` +
  push([`1:${JSON.stringify({ info })}`, `2:${JSON.stringify({ sections })}`]) + `</body></html>`;

const c = parseTgoHtml(htmlWithLd, "https://tgoyemek.com/restoranlar/128402");
eq("kaynak alanları", [c.source, c.sourceId, c.sourceUrl, c.sourceId === "128402"], ["tgo", "128402", "https://tgoyemek.com/restoranlar/128402", true]);
eq("ad / kategori", [c.name, c.category, c.sectorKey], ["Test Tatlıcısı", "Tatlı", "restoran"]);
eq("adres / ilçe / il / mahalle", [c.address, c.district, c.city, c.neighborhood], ["Deneme Cad. No:1, Kadıköy/İstanbul", "Kadıköy", "İstanbul", "Moda"]);
eq("koordinat", [c.lat, c.lng], [40.98, 29.02]);
eq("telefon / web yok (uydurulmaz)", [c.phone, c.website], [null, null]);
eq("çalışma saatleri", c.openingHours, "09:00-22:00");
eq("görsel bağlantıları", c.imageUrls, ["https://cdn.tgoapps.com/a.jpg"]);
eq("menü özeti", [c.menu.categories.map((x) => x.name), c.menu.productCount], [["Tatlılar"], 1]);
eq("raw puan bilgisi", [c.raw.rating, c.raw.ratingCount, c.raw.neighborhoodName], [4.2, 120, "Moda"]);

// JSON-LD olmadan (yalnız flight info + DOM) → yine ayrışır; saat yoksa info.workingHours kullanılır
const infoNoHours = { ...info, workingHours: undefined };
const htmlNoLd = `<html><head><title>Test Tatlıcısı - TGO</title></head><body>` +
  push([`1:${JSON.stringify({ info: infoNoHours })}`, `2:${JSON.stringify({ sections })}`]) + `</body></html>`;
const c2 = parseTgoHtml(htmlNoLd, "https://tgoyemek.com/restoranlar/128402");
eq("JSON-LD'siz yedek ayrıştırma", [c2.name, c2.address, c2.district, c2.city, c2.lat, c2.lng, c2.openingHours], ["Test Tatlıcısı", "Deneme Cad. No:1, Kadıköy/İstanbul", "Kadıköy", "İstanbul", 40.98, 29.02, null]);

// Hiç veri yoksa açık hata (uydurma kayıt üretilmez)
throwsStatus("boş sayfa → 422", () => parseTgoHtml("<html><head><title>Boş</title></head><body>Yok</body></html>", "https://tgoyemek.com/restoranlar/128402"), 422);

if (fails) { console.error(`\n${fails} test başarısız`); process.exit(1); }
console.log("\nTümü geçti");
