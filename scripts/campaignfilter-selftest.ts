/** Kampanya filtre parametresi çözümleme testleri.  Çalıştır: npx tsx --test scripts/campaignfilter-selftest.ts */
import assert from "node:assert/strict";
import { test } from "node:test";
import { CAMP_TYPES, VALIDITY_OPTIONS, campInitialFromParams } from "../lib/campaignFilter";

test("campInitialFromParams: URL parametreleri başlangıç değerlerine eşlenir", () => {
  const r = campInitialFromParams({
    q: "kahve",
    kategori: "kafe",
    sehir: "Bursa",
    ilce: "Nilüfer",
    semt: "Görükle",
    mahalle: "İhsaniye",
    tur: "percent",
    gecerlilik: "7",
  });
  assert.equal(r.initialQuery, "kahve");
  assert.equal(r.initialCategory, "kafe");
  assert.equal(r.initialCity, "Bursa");
  assert.equal(r.initialDistrict, "Nilüfer");
  assert.equal(r.initialQuarter, "Görükle");
  assert.equal(r.initialNeighborhood, "İhsaniye");
  assert.equal(r.initialType, "PERCENT");
  assert.equal(r.initialValidity, "7");
});

test("campInitialFromParams: dizi parametrelerde ilk değer, boş parametreler boş dize", () => {
  const r = campInitialFromParams({ q: ["döner", "kebap"], tur: ["QR_ONLY", "FIXED"], gecerlilik: ["open"] });
  assert.equal(r.initialQuery, "döner");
  assert.equal(r.initialType, "QR_ONLY");
  assert.equal(r.initialValidity, "open");
  const empty = campInitialFromParams({});
  assert.deepEqual(empty, {
    initialQuery: "",
    initialCategory: "",
    initialCity: "",
    initialDistrict: "",
    initialQuarter: "",
    initialNeighborhood: "",
    initialType: "",
    initialValidity: "",
  });
});

test("campInitialFromParams: bilinmeyen tür/geçerlilik reddedilir, il geriye dönük sehir alternatifi", () => {
  const r = campInitialFromParams({ tur: "BILINMEYEN", gecerlilik: "999", il: "TR" });
  assert.equal(r.initialType, "");
  assert.equal(r.initialValidity, "");
  assert.equal(r.initialCity, "TR");
  assert.equal(campInitialFromParams({ sehir: "Bursa", il: "TR" }).initialCity, "Bursa");
});

test("CAMP_TYPES / VALIDITY_OPTIONS: tür ve geçerlilik seçenekleri eksiksiz", () => {
  assert.deepEqual(
    CAMP_TYPES.map((x) => x.key),
    ["PERCENT", "FIXED", "PRODUCT", "HOUR", "DAY", "FIRST", "RETURN", "QR_ONLY"],
  );
  assert.deepEqual(
    VALIDITY_OPTIONS.map((x) => x.key),
    ["", "7", "30", "open"],
  );
});
