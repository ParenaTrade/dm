/** Görünüm modu sözleşmesi testleri.  Çalıştır: npx tsx --test scripts/viewmode-selftest.ts */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_VIEW_MODE,
  MODE_PARAM,
  isLegacyBusinessMode,
  legacyModeRedirectPath,
  parseMode,
  resolveViewMode,
} from "../lib/viewMode";

test("misafir / ilk ziyaret → müşteri (varsayılan)", () => {
  assert.equal(DEFAULT_VIEW_MODE, "musteri");
  assert.equal(resolveViewMode(), "musteri");
  assert.equal(resolveViewMode({ param: undefined, role: null }), "musteri");
  assert.equal(resolveViewMode({ param: "", role: undefined }), "musteri");
});

test("işletme rolü ana sayfayı işletme moduna çevirmez; herkes müşteri görünümü görür", () => {
  for (const r of ["isletme", "bayi", "business", "BUSINESS", "ADMIN", "admin", "CUSTOMER", "musteri", "isletme"]) {
    assert.equal(resolveViewMode({ role: r }), "musteri", r);
  }
});

test("eski ?mod=isletme parametresi görünümü değiştirmez", () => {
  assert.equal(resolveViewMode({ param: "isletme", role: "BUSINESS" }), "musteri");
  assert.equal(resolveViewMode({ param: ["isletme", "musteri"] }), "musteri");
  assert.equal(resolveViewMode({ param: "musteri", role: "ADMIN" }), "musteri");
});

test("parseMode: bilinen modlar (büyük/küçük harf, boşluk) dışındakiler null", () => {
  assert.equal(parseMode("musteri"), "musteri");
  assert.equal(parseMode(" ISLETME "), "isletme");
  assert.equal(parseMode(["isletme", "musteri"]), "isletme");
  assert.equal(parseMode("admin"), null);
  assert.equal(parseMode(""), null);
  assert.equal(parseMode(undefined), null);
  assert.equal(parseMode(42), null);
});

test("isLegacyBusinessMode: yalnızca mod=isletme için true", () => {
  assert.equal(isLegacyBusinessMode("isletme"), true);
  assert.equal(isLegacyBusinessMode(" ISLETME "), true);
  assert.equal(isLegacyBusinessMode(["musteri", "isletme"]), true);
  assert.equal(isLegacyBusinessMode("musteri"), false);
  assert.equal(isLegacyBusinessMode("xyz"), false);
  assert.equal(isLegacyBusinessMode(null), false);
});

test("legacyModeRedirectPath: mod parametresi silinir, diğer parametreler korunur", () => {
  assert.equal(MODE_PARAM, "mod");
  assert.equal(legacyModeRedirectPath(""), null);
  assert.equal(legacyModeRedirectPath("?mod=musteri"), null);
  assert.equal(legacyModeRedirectPath("?q=kahve"), null);
  assert.equal(legacyModeRedirectPath("?mod=isletme"), "/");
  assert.equal(legacyModeRedirectPath("mod=isletme"), "/");
  assert.equal(legacyModeRedirectPath("?mod=isletme&q=kahve"), "/?q=kahve");
  assert.equal(legacyModeRedirectPath("?q=kahve&mod=isletme&kategori=kafe"), "/?q=kahve&kategori=kafe");
  assert.equal(
    legacyModeRedirectPath(new URLSearchParams({ [MODE_PARAM]: "isletme", sehir: "İstanbul" })),
    `/?sehir=${encodeURIComponent("İstanbul")}`,
  );
});
