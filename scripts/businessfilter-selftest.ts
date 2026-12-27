/** İşletme keşfi saf yardımcı testleri.  Çalıştır: npx tsx --test scripts/businessfilter-selftest.ts */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EMPTY_LOCATION,
  comparePopular,
  countryLabel,
  distanceTo,
  externalUrl,
  formatDistanceKm,
  hasCoord,
  isBusinessOpen,
  locationChain,
  locationOptions,
  matchesBusinessText,
  matchesCategory,
  matchesLocation,
  popularityScore,
  sortBusinesses,
  type BusinessLocation,
  type LocationSelection,
} from "../lib/businessFilter";

const base = (o: Partial<BusinessLocation>): BusinessLocation => ({
  id: o.id ?? o.slug,
  slug: "x",
  name: "X",
  category: "kafe",
  country: "TR",
  city: "İstanbul",
  district: "Şişli",
  quarter: null,
  neighborhood: null,
  lat: null,
  lng: null,
  rating: 0,
  reviewCount: 0,
  verified: false,
  featured: false,
  ...o,
});

const A = base({
  slug: "a",
  name: "Kahve Durağı",
  district: "Şişli",
  quarter: "Mecidiyeköy",
  neighborhood: "Fulya Mahallesi",
  lat: 41.06,
  lng: 28.99,
  rating: 4.5,
  reviewCount: 20,
  verified: true,
});
const B = base({
  slug: "b",
  name: "Lahmacun Evi",
  category: "restoran",
  district: "Kadıköy",
  quarter: "Moda",
  lat: 40.98,
  lng: 29.03,
  rating: 4.8,
  reviewCount: 120,
  featured: true,
});
const C = base({
  slug: "c",
  name: "Berber Ali",
  category: "hizmet",
  country: "GE",
  city: "Batum",
  district: "Merkez",
  rating: 4.0,
  reviewCount: 3,
});

const ALL = [A, B, C];

test("countryLabel: bilinen ülke kodları Türkçe ad döner, bilinmeyen olduğu gibi kalır", () => {
  assert.equal(countryLabel("TR"), "Türkiye");
  assert.equal(countryLabel("tr"), "Türkiye");
  assert.equal(countryLabel("GE"), "Gürcistan");
  assert.equal(countryLabel("DE"), "DE");
  assert.equal(countryLabel(null), "");
});

test("locationOptions: bağlı hiyerarşi Ülke → İl → İlçe → Semt → Mahalle", () => {
  const none = locationOptions(ALL, EMPTY_LOCATION);
  assert.deepEqual(none.countries, ["GE", "TR"]);
  assert.deepEqual(none.cities, ["Batum", "İstanbul"]);
  assert.deepEqual(none.districts, ["Kadıköy", "Merkez", "Şişli"]);

  const trSel: LocationSelection = { ...EMPTY_LOCATION, country: "TR" };
  const tr = locationOptions(ALL, trSel);
  assert.deepEqual(tr.cities, ["İstanbul"]);
  assert.deepEqual(tr.districts, ["Kadıköy", "Şişli"]);

  const istSel: LocationSelection = { ...trSel, city: "İstanbul" };
  const ist = locationOptions(ALL, istSel);
  assert.deepEqual(ist.districts, ["Kadıköy", "Şişli"]);
  assert.deepEqual(ist.quarters, ["Mecidiyeköy", "Moda"]);
  assert.deepEqual(ist.neighborhoods, ["Fulya Mahallesi"]);

  const sisliSel: LocationSelection = { ...istSel, district: "Şişli" };
  const sisli = locationOptions(ALL, sisliSel);
  assert.deepEqual(sisli.quarters, ["Mecidiyeköy"]);
  assert.deepEqual(sisli.neighborhoods, ["Fulya Mahallesi"]);

  const kadiSel: LocationSelection = { ...istSel, district: "Kadıköy" };
  assert.deepEqual(locationOptions(ALL, kadiSel).quarters, ["Moda"]);
  assert.deepEqual(locationOptions(ALL, kadiSel).neighborhoods, []);

  // Veri olmayan semt/mahalle seçenekleri uydurulmaz, boş döner.
  assert.deepEqual(none.quarters, ["Mecidiyeköy", "Moda"]);
  assert.deepEqual(none.neighborhoods, ["Fulya Mahallesi"]);

  const noneSel: LocationSelection = { ...EMPTY_LOCATION, quarter: "Mecidiyeköy" };
  assert.deepEqual(locationOptions(ALL, noneSel).neighborhoods, ["Fulya Mahallesi"]);
});

test("matchesLocation: seçilen her seviye zorunlu, boş seviye herkesi kapsar", () => {
  assert.equal(matchesLocation(A, EMPTY_LOCATION), true);
  assert.equal(matchesLocation(A, { ...EMPTY_LOCATION, country: "TR" }), true);
  assert.equal(matchesLocation(C, { ...EMPTY_LOCATION, country: "TR" }), false);
  assert.equal(matchesLocation(A, { ...EMPTY_LOCATION, city: "İstanbul", district: "Şişli" }), true);
  assert.equal(matchesLocation(A, { ...EMPTY_LOCATION, district: "Kadıköy" }), false);
  assert.equal(matchesLocation(A, { ...EMPTY_LOCATION, quarter: "Mecidiyeköy" }), true);
  assert.equal(matchesLocation(B, { ...EMPTY_LOCATION, quarter: "Mecidiyeköy" }), false);
  assert.equal(matchesLocation(A, { ...EMPTY_LOCATION, neighborhood: "Fulya Mahallesi" }), true);
  assert.equal(matchesLocation(B, { ...EMPTY_LOCATION, neighborhood: "Fulya Mahallesi" }), false);
  // Veri yoksa mahalle filtresi eşleşmez (uydurma yok).
  assert.equal(matchesLocation(C, { ...EMPTY_LOCATION, quarter: "Merkez" }), false);
});

test("matchesBusinessText: Türkçe karakter ve büyük/küçük harf duyarsız arama", () => {
  assert.equal(matchesBusinessText(A, ""), true);
  assert.equal(matchesBusinessText(A, "   "), true);
  assert.equal(matchesBusinessText(A, "kahve"), true);
  assert.equal(matchesBusinessText(A, "KAHVE DURAGI"), true);
  assert.equal(matchesBusinessText(A, "sisli"), true);
  assert.equal(matchesBusinessText(A, "ŞİŞLİ"), true);
  assert.equal(matchesBusinessText(A, "mecidiyekoy"), true);
  assert.equal(matchesBusinessText(A, "fulya"), true);
  assert.equal(matchesBusinessText(A, "turkiye"), true);
  assert.equal(matchesBusinessText(B, "lahmacun"), true);
  assert.equal(matchesBusinessText(B, "kadikoy"), true);
  assert.equal(matchesBusinessText(B, "kahve"), false);
});

test("matchesCategory: kategori ve alt kategori eşleşir", () => {
  const b = base({ slug: "d", category: "restoran", subCategory: "kafe" });
  assert.equal(matchesCategory(b, ""), true);
  assert.equal(matchesCategory(b, "restoran"), true);
  assert.equal(matchesCategory(b, "kafe"), true);
  assert.equal(matchesCategory(b, "giyim"), false);
});

test("popularityScore / comparePopular: gerçek sinyaller kullanılır, sahte veri yok", () => {
  assert.ok(popularityScore(A) > popularityScore(C));
  assert.ok(popularityScore(B) > popularityScore(A)); // featured + rating + yorum
  const feat = base({ slug: "f", featured: true, verified: false, rating: 3, reviewCount: 0 });
  const ver = base({ slug: "v", featured: false, verified: true, rating: 5, reviewCount: 50 });
  assert.ok(popularityScore(feat) > popularityScore(ver));

  const low = base({ slug: "low", rating: 4, reviewCount: 5 });
  const viewed = base({ slug: "viewed", rating: 4, reviewCount: 5 });
  assert.ok(popularityScore(viewed, 40) > popularityScore(low, 0));
  const views = { low: 0, viewed: 40 };
  assert.ok(comparePopular(low, viewed, views) > 0);
  assert.ok(comparePopular(viewed, low, views) < 0);
});

test("hasCoord / distanceTo: geçerli koordinat yoksa null", () => {
  assert.equal(hasCoord(A), true);
  assert.equal(hasCoord(C), false);
  assert.equal(hasCoord({ lat: 999, lng: 28 }), false);
  assert.equal(hasCoord({ lat: 0, lng: 0 }), false); // (0,0) geçersiz sayılır
  assert.equal(distanceTo(A, null), null);
  assert.equal(distanceTo(C, { lat: 41.0, lng: 29.0 }), null);
  const d = distanceTo(A, { lat: 41.06, lng: 28.995 });
  assert.ok(d !== null && d > 0 && d < 1);
});

test("sortBusinesses: distance (konum varsa yakından uzağa, koordinatsızlar sona)", () => {
  const pos = { lat: 41.0, lng: 29.0 };
  const sorted = sortBusinesses(ALL, "distance", pos);
  assert.deepEqual(sorted.map((b) => b.slug), ["b", "a", "c"]); // B (Kadıköy) A'dan daha yakın
  const sorted2 = sortBusinesses(ALL, "distance", { lat: 41.06, lng: 28.99 });
  assert.equal(sorted2[0].slug, "a");
  assert.equal(sorted2[2].slug, "c");
});

test("sortBusinesses: konum yokken distance popülerliğe düşer; popular ve rating çalışır", () => {
  const noPos = sortBusinesses(ALL, "distance", null);
  assert.equal(noPos[0].slug, "b"); // featured

  const byPop = sortBusinesses(ALL, "popular", null, { a: 0, b: 0, c: 0 });
  assert.equal(byPop[0].slug, "b");

  const byViews = sortBusinesses([A, base({ slug: "z", name: "Z", rating: 4.5, reviewCount: 20, verified: true })], "popular", null, { z: 30 });
  assert.equal(byViews[0].slug, "z");

  const byRating = sortBusinesses(ALL, "rating", null);
  assert.deepEqual(byRating.map((b) => b.slug), ["b", "a", "c"]);
});

test("isBusinessOpen: saat yoksa null (bilinmiyor); açık/kapalı doğru hesaplanır", () => {
  assert.equal(isBusinessOpen(undefined, "TR"), null);
  assert.equal(isBusinessOpen([], "TR"), null);
  const all = (o: string, c: string, closed = false) =>
    Array.from({ length: 7 }, (_, d) => ({ dayOfWeek: d, opensAt: o, closesAt: c, closed }));
  // 2026-12-27 10:00 UTC → İstanbul 13:00
  const now = new Date("2026-12-27T10:00:00Z");
  assert.equal(isBusinessOpen(all("09:00", "18:00"), "TR", now), true);
  assert.equal(isBusinessOpen(all("09:00", "12:00"), "TR", now), false);
  assert.equal(isBusinessOpen(all("09:00", "18:00", true), "TR", now), false);
});

test("locationChain: veri olan seviyeler küçükten büyüğe birleşir", () => {
  assert.equal(locationChain(A), "Fulya Mahallesi, Mecidiyeköy, Şişli, İstanbul");
  assert.equal(locationChain(B), "Moda, Kadıköy, İstanbul");
  assert.equal(locationChain(C), "Merkez, Batum");
  assert.equal(locationChain({ city: "İstanbul", district: "Şişli" }), "Şişli, İstanbul");
  assert.equal(locationChain({}), "");
});

test("formatDistanceKm: metre / tek ondalık km / tam km", () => {
  assert.equal(formatDistanceKm(0.42), "400 m");
  assert.equal(formatDistanceKm(0.46), "500 m");
  assert.equal(formatDistanceKm(0.01), "50 m");
  assert.equal(formatDistanceKm(1.24), "1,2 km");
  assert.equal(formatDistanceKm(12.4), "12 km");
});

test("externalUrl: şema ekler, geçersiz/boş değerleri reddeder", () => {
  assert.equal(externalUrl("example.com"), "https://example.com");
  assert.equal(externalUrl("http://example.com"), "http://example.com");
  assert.equal(externalUrl("https://example.com/yol"), "https://example.com/yol");
  assert.equal(externalUrl("//cdn.example.com"), "https://cdn.example.com");
  assert.equal(externalUrl("  "), null);
  assert.equal(externalUrl(""), null);
  assert.equal(externalUrl(null), null);
});
