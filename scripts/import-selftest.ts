/**
 * İçe aktarma yardımcıları self-test (ağ/DB gerektirmez):
 *   npx tsx scripts/import-selftest.ts
 */
import { buildOverpassQuery, categoryOf, normalizePhone, normalizeWebsite, parseOverpass } from "../lib/importers/osm";
import { extractImageUrls, isPrivateIp, robotsAllows } from "../lib/importers/html";

let fails = 0;
function eq(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { fails++; console.error(`FAIL ${name}\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`); }
  else console.log(`ok   ${name}`);
}

// --- kategori eşleme
eq("cafe", categoryOf({ amenity: "cafe" }), "kafe");
eq("bakery → fırın", categoryOf({ shop: "bakery" }), "firin");
eq("nuts → kuruyemiş", categoryOf({ shop: "nuts" }), "kuruyemis");
eq("deli → şarküteri", categoryOf({ shop: "deli" }), "sarkuteri");
eq("supermarket → market", categoryOf({ shop: "supermarket" }), "market");
eq("ilgisiz etiket", categoryOf({ shop: "clothes" }), null);

// --- telefon / web
eq("telefon ilk numara", normalizePhone("+90 212 555 11 22; +90 212 555 33 44"), "+902125551122");
eq("kısa telefon reddedilir", normalizePhone("123"), null);
eq("web şeması eklenir", normalizeWebsite("www.ornek.com.tr"), "https://www.ornek.com.tr/");
eq("geçersiz web", normalizeWebsite("javascript:alert(1)"), null);

// --- Overpass sorgusu
const q = buildOverpassQuery({ areaId: 1234, bbox: null, label: "x" }, ["kafe", "firin"]);
eq("alan kimliği 3600000000+id", q.includes("area(3600001234)->.a;"), true);
eq("kafe filtresi", q.includes('nwr["amenity"="cafe"]["name"](area.a);'), true);
eq("bbox sorgusu", buildOverpassQuery({ areaId: null, bbox: [40, 28, 41, 29], label: "x" }, ["market"]).includes("(40,28,41,29)"), true);

// --- Overpass ayrıştırma
const parsed = parseOverpass({
  elements: [
    { type: "node", id: 1, lat: 41.0, lon: 29.0, tags: { name: "Kuruyemişçi Ali", shop: "nuts", phone: "0216 333 44 55", website: "kuruyemisci.example", "addr:street": "Bağdat Cd.", "addr:housenumber": "12", image: "https://img.example/a.jpg" } },
    { type: "way", id: 2, center: { lat: 41.1, lon: 29.1 }, tags: { name: "Simit Fırını", shop: "bakery" } },
    { type: "node", id: 3, lat: 1, lon: 1, tags: { shop: "bakery" } },          // adsız → atlanır
    { type: "node", id: 4, lat: 1, lon: 1, tags: { name: "Giyim", shop: "clothes" } }, // ilgisiz
    { type: "node", id: 1, lat: 41.0, lon: 29.0, tags: { name: "Kuruyemişçi Ali", shop: "nuts" } }, // yinelenen
  ],
}, { city: "İstanbul", district: "Kadıköy" });
eq("3 öğe elenir", parsed.length, 2);
eq("alanlar", [parsed[0].sourceId, parsed[0].category, parsed[0].sectorKey, parsed[0].address, parsed[0].district, parsed[0].imageUrls], ["node/1", "Kuruyemiş", "market", "Bağdat Cd. 12", "Kadıköy", ["https://img.example/a.jpg"]]);
eq("way merkez koordinatı", [parsed[1].lat, parsed[1].lng], [41.1, 29.1]);

// --- güvenlik: SSRF
eq("özel IP: 10.x", isPrivateIp("10.0.0.5"), true);
eq("özel IP: 192.168", isPrivateIp("192.168.1.1"), true);
eq("özel IP: metadata", isPrivateIp("169.254.169.254"), true);
eq("özel IP: loopback", isPrivateIp("127.0.0.1"), true);
eq("genel IP", isPrivateIp("8.8.8.8"), false);

// --- robots.txt
eq("robots: izinli", robotsAllows("User-agent: *\nDisallow: /admin", "/"), true);
eq("robots: yasak", robotsAllows("User-agent: *\nDisallow: /", "/"), false);
eq("robots: allow ezer", robotsAllows("User-agent: *\nDisallow: /\nAllow: /", "/"), true);
eq("robots: başka bot", robotsAllows("User-agent: Googlebot\nDisallow: /", "/"), true);

// --- görsel çıkarma
const html = `<html><head>
<meta property="og:image" content="/img/kapak.jpg">
<script type="application/ld+json">{"@type":"Bakery","image":["https://cdn.example/1.jpg"],"logo":{"url":"/logo.png"}}</script>
</head></html>`;
eq("og:image + JSON-LD", extractImageUrls(html, new URL("https://isletme.example/")), ["https://isletme.example/img/kapak.jpg", "https://cdn.example/1.jpg", "https://isletme.example/logo.png"]);

if (fails) { console.error(`\n${fails} test başarısız`); process.exit(1); }
console.log("\nTümü geçti");
