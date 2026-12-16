// Kabul testleri: gerçek PostgreSQL + `next start` (üretim modu) + SMTP yakalayıcı.
// Çalıştırma: node scripts/e2e.mjs   (embedded-postgres ve @electric-sql/pglite gerekir: npm i --no-save embedded-postgres)
import { spawn, spawnSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const EmbeddedPostgres = (await import("embedded-postgres")).default;
const Stripe = require("stripe");
const { Client } = require("pg");

const PG_PORT = 54401;
const APP_PORT = 3111;
const SMTP_PORT = 2525;
const BASE = `http://127.0.0.1:${APP_PORT}`;
const DBURL = `postgresql://postgres:postgres@127.0.0.1:${PG_PORT}/tikbox`;
const STRIPE_SECRET = "whsec_test_secret_123";
const PAYTR = { id: "123456", key: "test_merchant_key", salt: "test_merchant_salt" };

/* ------------------------- sonuç toplama ------------------------- */
const results = [];
let section = "";
const sec = (name) => { section = name; console.log(`\n== ${name}`); };
function check(name, cond, detail = "") {
  results.push({ section, name, ok: Boolean(cond) });
  console.log(`${cond ? "✅" : "❌"} ${name}${!cond && detail ? `  → ${detail}` : ""}`);
}

/* ------------------------- SMTP yakalayıcı ------------------------- */
const mails = [];
function decodePart(headers, body) {
  const enc = (/content-transfer-encoding:\s*(\S+)/i.exec(headers)?.[1] ?? "7bit").toLowerCase();
  if (enc === "base64") return Buffer.from(body.replace(/\s+/g, ""), "base64").toString("utf8");
  if (enc === "quoted-printable") {
    const clean = body.replace(/=\r?\n/g, "");
    const bytes = [];
    for (let i = 0; i < clean.length; i += 1) {
      if (clean[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(clean.slice(i + 1, i + 3))) { bytes.push(parseInt(clean.slice(i + 1, i + 3), 16)); i += 2; }
      else bytes.push(...Buffer.from(clean[i], "utf8"));
    }
    return Buffer.from(bytes).toString("utf8");
  }
  return body;
}
function parseMail(raw) {
  const to = /^To:\s*(.+)$/im.exec(raw)?.[1]?.trim() ?? "";
  const subjectRaw = /^Subject:\s*(.+)$/im.exec(raw)?.[1]?.trim() ?? "";
  const subject = subjectRaw.startsWith("=?") ? subjectRaw.replace(/=\?UTF-8\?[BQ]\?([^?]+)\?=/gi, (_, b) => { try { return Buffer.from(b, "base64").toString("utf8"); } catch { return b; } }) : subjectRaw;
  const parts = raw.split(/\r?\n--[^\r\n]+/);
  let text = "";
  for (const part of parts) {
    const [h, ...rest] = part.split(/\r?\n\r?\n/);
    if (/content-transfer-encoding/i.test(h ?? "")) text += decodePart(h, rest.join("\n\n")) + "\n";
  }
  if (!text) text = raw;
  return { to, subject, text, raw };
}
net.createServer((sock) => {
  let buf = "", data = false, cur = "";
  sock.write("220 sink ESMTP\r\n");
  sock.on("data", (d) => {
    buf += d.toString();
    let i;
    while ((i = buf.indexOf("\r\n")) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      if (data) {
        if (line === ".") { data = false; mails.push(parseMail(cur)); cur = ""; sock.write("250 OK\r\n"); } else cur += (line.startsWith("..") ? line.slice(1) : line) + "\r\n";
      } else if (/^(EHLO|HELO)/i.test(line)) sock.write("250 sink\r\n");
      else if (/^DATA/i.test(line)) { data = true; sock.write("354 go\r\n"); }
      else if (/^QUIT/i.test(line)) { sock.write("221 bye\r\n"); sock.end(); }
      else sock.write("250 OK\r\n");
    }
  });
}).listen(SMTP_PORT, "127.0.0.1");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitMail(to, includes, since = 0, tries = 40) {
  for (let i = 0; i < tries; i += 1) {
    const found = mails.slice(since).filter((m) => m.to.includes(to) && m.text.includes(includes));
    if (found.length) return found[found.length - 1];
    await sleep(150);
  }
  return null;
}
const tokenFrom = (mail) => /token=([A-Za-z0-9_-]+)/.exec(mail?.text ?? "")?.[1] ?? "";

/* ------------------------- HTTP yardımcıları ------------------------- */
let ipCounter = 10;
function newJar() { ipCounter += 1; return { cookie: "", ip: `10.1.${Math.floor(ipCounter / 250)}.${ipCounter % 250}` }; }
async function call(jar, method, path, body, extra = {}) {
  const headers = { "x-forwarded-for": jar?.ip ?? "10.9.9.9", ...(extra.headers ?? {}) };
  if (jar?.cookie) headers.cookie = jar.cookie;
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers["content-type"] = "application/json"; payload = JSON.stringify(body); }
  const res = await fetch(BASE + path, { method, headers, body: payload, redirect: "manual" });
  const set = res.headers.getSetCookie?.() ?? [];
  for (const c of set) {
    const m = /^tikbox_session=([^;]*)/.exec(c);
    if (m) jar.cookie = m[1] ? `tikbox_session=${m[1]}` : "";
  }
  let json = null; const text = await res.text();
  try { json = JSON.parse(text); } catch { /* düz metin */ }
  return { status: res.status, json, text, headers: res.headers };
}

// Oturum açık mı? Korumalı bir uç noktaya sorar: 401 = oturum yok, 404 = oturum var (sipariş yok).
const loggedIn = async (jar) => (await call(jar, "GET", "/api/orders/TMXYOKBOYLESIPARIS")).status === 404;

/* ------------------------- DB ------------------------- */
let pg;
const q = async (sql, params) => (await pg.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];

/* ------------------------- hazırlık ------------------------- */
let pgServer, app;
async function cleanup() {
  try { app?.kill("SIGKILL"); } catch {}
  try { await pg?.end(); } catch {}
  try { await pgServer?.stop(); } catch {}
}
process.on("exit", () => { try { app?.kill("SIGKILL"); } catch {} });

console.log("PostgreSQL başlatılıyor…");
rmSync("/tmp/pgdata_e2e", { recursive: true, force: true });
pgServer = new EmbeddedPostgres({ databaseDir: "/tmp/pgdata_e2e", user: "postgres", password: "postgres", port: PG_PORT, persistent: false, createPostgresUser: true });
await pgServer.initialise();
await pgServer.start();
await pgServer.createDatabase("tikbox");
pg = new Client({ connectionString: DBURL });
await pg.connect();
await pg.query(`create schema if not exists auth; create or replace function auth.uid() returns uuid language sql as $$ select null::uuid $$; create publication supabase_realtime;`);

// Mevcut (eski şema) veritabanı senaryosu: önce temel şema, sonra BAZI eski veriler, sonra göç
await pg.query(readFileSync("supabase/schema.sql", "utf8"));
await pg.query(`insert into users (email, name, password_hash, referral_code) values ('Eski.Kullanici+x@gmail.com','Eski','x','ESKI01')`);
const legacyUser = await one(`select id from users where email='Eski.Kullanici+x@gmail.com'`);
await pg.query(`insert into sessions (token, user_id, expires_at) values ('duz-metin-eski-token', $1, now() + interval '1 day')`, [legacyUser.id]);
await pg.query(readFileSync("supabase/migrations/20261214_odeme_eposta.sql", "utf8"));
await pg.query(readFileSync("supabase/migrations/20261214_odeme_eposta.sql", "utf8")); // idempotent
await pg.query(readFileSync("supabase/migrations/20261216_tikbox_altyapi.sql", "utf8"));
await pg.query(readFileSync("supabase/migrations/20261216_tikbox_altyapi.sql", "utf8")); // idempotent
await pg.query(readFileSync("supabase/migrations/20261217_yayinci_akisi.sql", "utf8"));
await pg.query(readFileSync("supabase/migrations/20261217_yayinci_akisi.sql", "utf8")); // idempotent

for (let i = 0; i < 2; i += 1) await pg.query(readFileSync("supabase/migrations/20261218_canli_izleyici.sql", "utf8"));
for (let i = 0; i < 2; i += 1) await pg.query(readFileSync("supabase/migrations/20261219_etkilesim_sayaclari.sql", "utf8")); // idempotent

// sahte izleyici API'si
let viewerDown = false, viewerCalls = 0;
http.createServer((req, res) => {
  viewerCalls += 1;
  if (viewerDown) return res.writeHead(500).end();
  res.end(JSON.stringify({ streamers: [{ handle: "e2e_yayinci", viewers: 321, isLive: true }] }));
}).listen(3112).unref();

sec("0) Göç (mevcut veritabanı üzerinde)");
check("Eski düz metin oturumlar temizlendi", (await one(`select count(*)::int c from sessions`)).c === 0);
check("Kanonik e-posta geriye dönük dolduruldu (gmail nokta/+etiket)", (await one(`select email_canonical e from users where id=$1`, [legacyUser.id])).e === "eskikullanici@gmail.com");
check("plan_prices dolduruldu, diğer para birimi NULL (satın alınamaz)", (await one(`select count(*)::int c from plan_prices where amount_cents is null`)).c > 0);
check("Tüm tablolarda RLS açık", (await one(`select count(*)::int c from pg_tables where schemaname='public' and not rowsecurity`)).c === 0);

// seed CLI (demo yok)
const seedRun = spawnSync("npx", ["tsx", "src/db/seed-cli.ts"], { env: { ...process.env, DATABASE_URL: DBURL, NODE_ENV: "production" }, encoding: "utf8" });
check("npm run seed çalışıyor (üretim: demo YOK)", seedRun.status === 0 && !(await one(`select 1 x from users where email='demo@tikbox.tr'`)), seedRun.stderr?.slice(0, 200));

// fiyatlar (kullanıcının yapacağı işlem)
await pg.query(`update plan_prices set amount_cents=59900 where currency='TRY' and plan_id=(select id from plans where slug='tam-erisim')`);
await pg.query(`update plan_prices set amount_cents=1799 where currency='USD' and plan_id=(select id from plans where slug='tam-erisim')`);
await pg.query(`insert into bank_accounts (bank_name, account_holder, iban, currency) values ('Test Bank','Test Sahibi','TR330006100519786457841326','TRY')`);
await pg.query(`insert into crypto_wallets (network, asset, address) values ('TRC20','USDT','TXYZabcdefghijklmnopqrstuvwx123456')`);

console.log("Uygulama başlatılıyor (next start)…");
const env = {
  ...process.env, DATABASE_URL: DBURL, PORT: String(APP_PORT), NODE_ENV: "production",
  NEXT_PUBLIC_SITE_URL: BASE, TRUST_PROXY: "1",
  VIEWER_API_URL: "http://127.0.0.1:3112/viewers", VIEWER_REFRESH_SECONDS: "1",
  ENGAGEMENT_INGEST_TOKEN: "test-engagement-token-0123456789",
  SMTP_HOST: "127.0.0.1", SMTP_PORT: String(SMTP_PORT), EMAIL_FROM: "TikBox <no-reply@test.local>",
  PAYMENTS_ENABLED: "bank,crypto,stripe,paytr", PAYMENTS_ALLOW_SIMULATED: "1",
  STRIPE_SECRET_KEY: "sk_test_dummy", STRIPE_WEBHOOK_SECRET: STRIPE_SECRET,
  PAYTR_MERCHANT_ID: PAYTR.id, PAYTR_MERCHANT_KEY: PAYTR.key, PAYTR_MERCHANT_SALT: PAYTR.salt,
};
app = spawn("npx", ["next", "start", "-p", String(APP_PORT)], { env, stdio: ["ignore", "pipe", "pipe"] });
let appLog = ""; app.stdout.on("data", (d) => (appLog += d)); app.stderr.on("data", (d) => (appLog += d));
for (let i = 0; i < 60; i += 1) { try { const r = await fetch(BASE + "/api/health"); if (r.ok) break; } catch {} await sleep(500); }

/* ------------------------- kullanıcı yardımcıları ------------------------- */
let userSeq = 0;
async function makeUser({ verify = true, name = "Test Kullanici", referredBy, emailOverride } = {}) {
  userSeq += 1;
  const jar = newJar();
  const email = emailOverride ?? `kullanici${userSeq}@test.local`;
  const since = mails.length;
  const r = await call(jar, "POST", "/api/auth/signup", { name, email, password: "sifre12345", referredBy });
  if (r.status !== 200) throw new Error(`signup başarısız ${r.status} ${r.text}`);
  const mail = null; // e-posta doğrulaması yok
  const row = await one(`select id, referral_code from users where email=$1`, [email]);
  return { jar, email, id: row.id, code: row.referral_code, mail };
}
async function makeAdmin() {
  const a = await makeUser({ name: "Yonetici" });
  await pg.query(`update users set role='admin' where id=$1`, [a.id]);
  return a;
}
async function planId(slug) { return (await one(`select id from plans where slug=$1`, [slug])).id; }
async function gameId(slug) { return (await one(`select id from games where slug=$1`, [slug])).id; }
async function subs(userId, slug) { return q(`select * from subscriptions where user_id=$1 ${slug ? "and plan_slug=$2" : ""} order by created_at`, slug ? [userId, slug] : [userId]); }
async function insertOrder({ userId, planSlug = "tam-erisim", provider, currency, amount, status = "awaiting_payment", gameId = null }) {
  const orderNo = "TMX" + randomBytes(6).toString("hex").toUpperCase();
  const row = await one(
    `insert into orders (order_no,user_id,plan_id,plan_slug,game_id,provider,currency,subtotal_cents,amount_cents,status,expires_at)
     values ($1,$2,(select id from plans where slug=$3),$3,$4,$5,$6,$7,$7,$8, now() + interval '1 hour') returning id, order_no`,
    [orderNo, userId, planSlug, gameId, provider, currency, amount, status],
  );
  return row;
}

/* ============================ TESTLER ============================ */
const stripeClient = new Stripe("sk_test_dummy");
const stripeEvent = (id, type, obj) => JSON.stringify({ id, object: "event", api_version: "2020-08-27", created: Math.floor(Date.now() / 1000), type, livemode: false, pending_webhooks: 1, request: { id: null, idempotency_key: null }, data: { object: obj } });
const stripePost = (payload, secret = STRIPE_SECRET, badSig = false) => {
  const sig = badSig ? "t=1,v1=deadbeef" : stripeClient.webhooks.generateTestHeaderString({ payload, secret });
  return fetch(BASE + "/api/webhooks/stripe", { method: "POST", headers: { "stripe-signature": sig, "content-type": "application/json" }, body: payload });
};
const paytrHash = (oid, status, total) => createHmac("sha256", PAYTR.key).update(oid + PAYTR.salt + status + total).digest("base64");
const paytrPost = (fields) => fetch(BASE + "/api/webhooks/paytr", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields).toString() });

sec("1) Ödeme: ödemesiz abonelik yok");
{
  const u = await makeUser();
  const old = await call(u.jar, "POST", "/api/checkout", { planSlug: "tam-erisim", email: "x@y.com", name: "x", password: "123456" });
  check("Eski /api/checkout uç noktası yok (404/405)", old.status === 404 || old.status === 405, String(old.status));
  const r = await call(u.jar, "POST", "/api/orders", { planSlug: "tam-erisim", provider: "bank", accepted: true });
  check("Sipariş oluşur ama abonelik AÇILMAZ (ödeme yok)", r.status === 200 && (await subs(u.id)).length === 0, r.text.slice(0, 160));
  const bad = await call(u.jar, "POST", "/api/orders", { planSlug: "tam-erisim", provider: "bank", accepted: false });
  check("Sözleşme kabulü olmadan sipariş reddedilir", bad.status === 400);
  const sim = await call(u.jar, "POST", "/api/orders", { planSlug: "tam-erisim", provider: "simulated", accepted: true });
  check("Üretimde 'simulated' yöntemi çalışmaz (PAYMENTS_ALLOW_SIMULATED=1 olsa bile)", sim.status === 400 && (await subs(u.id)).length === 0, String(sim.status));
  const orderNo = r.json?.orderNo;
  const row = await one(`select amount_cents, currency, status from orders where order_no=$1`, [orderNo]);
  check("Tutar sunucuda hesaplandı (TRY 59900)", row?.amount_cents === 59900 && row?.currency === "TRY");
  const injected = await call(u.jar, "POST", "/api/orders", { planSlug: "tam-erisim", provider: "bank", accepted: true, amountCents: 1, priceCents: 1 });
  const inj = await one(`select amount_cents from orders where order_no=$1`, [injected.json?.orderNo]);
  check("İstemciden gelen tutar yok sayılır", inj?.amount_cents === 59900);
}

sec("2) Stripe webhook");
{
  const u = await makeUser();
  const o = await insertOrder({ userId: u.id, provider: "stripe", currency: "USD", amount: 1799 });
  const session = { id: "cs_test_1", object: "checkout.session", payment_status: "paid", amount_total: 1799, currency: "usd", metadata: { order_id: o.id }, payment_intent: "pi_test_1" };
  const payload = stripeEvent("evt_1", "checkout.session.completed", session);
  const bad = await stripePost(payload, STRIPE_SECRET, true);
  check("Geçersiz imza → 400", bad.status === 400);
  const wrongSecret = await stripePost(payload, "whsec_baska");
  check("Yanlış gizli anahtar → 400", wrongSecret.status === 400);
  check("Geçersiz imza abonelik açmaz", (await subs(u.id)).length === 0);
  const ok = await stripePost(payload);
  check("Geçerli olay → 200", ok.status === 200);
  check("Abonelik 1 adet", (await subs(u.id, "tam-erisim")).length === 1);
  for (let i = 0; i < 4; i += 1) await stripePost(payload);
  check("Aynı olay 5 kez → hâlâ 1 abonelik", (await subs(u.id, "tam-erisim")).length === 1);
  check("Aynı olay 5 kez → hâlâ 1 ödeme kaydı", (await one(`select count(*)::int c from payments where user_id=$1`, [u.id])).c === 1);
  await stripePost(stripeEvent("evt_1b", "checkout.session.async_payment_succeeded", session));
  check("Farklı olay kimliğiyle tekrar → yine 1 abonelik", (await subs(u.id, "tam-erisim")).length === 1);
  check("Tüm oyunlar lisanslandı", (await one(`select count(*)::int c from library_items where user_id=$1`, [u.id])).c > 0);

  const u2 = await makeUser();
  const o2 = await insertOrder({ userId: u2.id, provider: "stripe", currency: "USD", amount: 1799 });
  await stripePost(stripeEvent("evt_2", "checkout.session.completed", { ...session, id: "cs_test_2", amount_total: 100, metadata: { order_id: o2.id } }));
  const st = await one(`select status, flag from orders where id=$1`, [o2.id]);
  check("Tutar uyuşmazlığı → aktivasyon YOK, sipariş incelemeye", (await subs(u2.id)).length === 0 && st.status === "awaiting_review" && st.flag === "amount_mismatch", JSON.stringify(st));
  const u3 = await makeUser();
  const o3 = await insertOrder({ userId: u3.id, provider: "stripe", currency: "USD", amount: 1799 });
  await stripePost(stripeEvent("evt_3", "checkout.session.completed", { ...session, id: "cs_test_3", currency: "try", metadata: { order_id: o3.id } }));
  check("Para birimi uyuşmazlığı → aktivasyon YOK", (await subs(u3.id)).length === 0);
  const u4 = await makeUser();
  const o4 = await insertOrder({ userId: u4.id, provider: "stripe", currency: "USD", amount: 1799 });
  await stripePost(stripeEvent("evt_4", "checkout.session.completed", { ...session, id: "cs_test_4", payment_status: "unpaid", metadata: { order_id: o4.id } }));
  check("payment_status ≠ paid → aktivasyon YOK", (await subs(u4.id)).length === 0);
  // iade → işaretle, lisansı otomatik kaldırma
  await stripePost(stripeEvent("evt_5", "charge.refunded", { id: "ch_1", object: "charge", payment_intent: "pi_test_1", refunded: true }));
  const refunded = await one(`select status from orders where id=$1`, [o.id]);
  check("İade → sipariş 'refunded' işaretlendi", refunded.status === "refunded");
  check("İade → lisans OTOMATİK kaldırılmadı", (await subs(u.id, "tam-erisim")).length === 1 && (await one(`select count(*)::int c from library_items where user_id=$1`, [u.id])).c > 0);
  await stripePost(stripeEvent("evt_6", "checkout.session.completed", { ...session, id: "cs_test_6", metadata: { order_id: o.id } }));
  check("İade edilmiş siparişe gelen yeni olay yeniden aktivasyon yapmaz", (await subs(u.id, "tam-erisim")).length === 1);
}

sec("3) PayTR bildirimi");
{
  const u = await makeUser();
  const o = await insertOrder({ userId: u.id, provider: "paytr", currency: "TRY", amount: 59900 });
  const bad = await paytrPost({ merchant_oid: o.order_no, status: "success", total_amount: "59900", hash: "sahte" });
  check("Geçersiz hash → yanıt 'OK'", (await bad.text()) === "OK");
  check("Geçersiz hash → abonelik YOK", (await subs(u.id)).length === 0);
  const good = { merchant_oid: o.order_no, status: "success", total_amount: "59900", hash: paytrHash(o.order_no, "success", "59900") };
  const r1 = await paytrPost(good);
  check("Geçerli bildirim → düz metin 'OK'", r1.status === 200 && (await r1.text()) === "OK");
  check("Geçerli 'success' → abonelik açıldı", (await subs(u.id, "tam-erisim")).length === 1);
  await paytrPost(good); await paytrPost(good);
  check("Tekrar bildirim idempotent (1 abonelik, 1 ödeme)", (await subs(u.id, "tam-erisim")).length === 1 && (await one(`select count(*)::int c from payments where user_id=$1`, [u.id])).c === 1);

  const u2 = await makeUser();
  const o2 = await insertOrder({ userId: u2.id, provider: "paytr", currency: "TRY", amount: 59900 });
  await paytrPost({ merchant_oid: o2.order_no, status: "success", total_amount: "100", hash: paytrHash(o2.order_no, "success", "100") });
  check("Tutar uyuşmazlığı → aktivasyon YOK", (await subs(u2.id)).length === 0);
  const u3 = await makeUser();
  const o3 = await insertOrder({ userId: u3.id, provider: "paytr", currency: "TRY", amount: 59900 });
  const rf = await paytrPost({ merchant_oid: o3.order_no, status: "failed", total_amount: "59900", hash: paytrHash(o3.order_no, "failed", "59900") });
  check("'failed' bildirimi → sipariş failed, yanıt OK", (await rf.text()) === "OK" && (await one(`select status from orders where id=$1`, [o3.id])).status === "failed" && (await subs(u3.id)).length === 0);
}

sec("4) Havale / EFT (yönetici onayı)");
const admin = await makeAdmin();
{
  const u = await makeUser();
  const c = await call(u.jar, "POST", "/api/orders", { planSlug: "tam-erisim", provider: "bank", accepted: true });
  const no = c.json.orderNo;
  check("Onaysız aktivasyon yok", (await subs(u.id)).length === 0);
  const page = await call(u.jar, "GET", `/odeme/siparis/${no}`);
  check("Sipariş sayfası banka bilgisini ve açıklama kodunu gösterir", page.status === 200 && page.text.includes("TR330006100519786457841326") && page.text.includes(no));
  const fd = new FormData();
  fd.set("senderName", "Ali Veli"); fd.set("amount", "599"); fd.set("paidAt", "2026-12-14T10:00");
  fd.set("receipt", new Blob([Buffer.from("MZ-calistirilabilir")], { type: "application/x-msdownload" }), "virus.exe");
  const badFile = await call(u.jar, "POST", `/api/orders/${no}/notify`, fd);
  check("Dekont: izin verilmeyen dosya türü reddedilir", badFile.status === 400, badFile.text.slice(0, 120));
  const big = new FormData();
  big.set("senderName", "Ali Veli"); big.set("amount", "599"); big.set("paidAt", "2026-12-14T10:00");
  big.set("receipt", new Blob([Buffer.alloc(5 * 1024 * 1024 + 10)], { type: "image/png" }), "buyuk.png");
  const bigRes = await call(u.jar, "POST", `/api/orders/${no}/notify`, big);
  check("Dekont: 5 MB üstü reddedilir", bigRes.status === 400);
  const fd2 = new FormData();
  fd2.set("senderName", "Ali Veli"); fd2.set("amount", "599"); fd2.set("paidAt", "2026-12-14T10:00");
  const n = await call(u.jar, "POST", `/api/orders/${no}/notify`, fd2);
  check("Ödeme bildirimi → sipariş incelemeye (awaiting_review)", n.status === 200 && (await one(`select status from orders where order_no=$1`, [no])).status === "awaiting_review", n.text.slice(0, 120));
  check("Bildirim sonrası da aktivasyon yok", (await subs(u.id)).length === 0);
  const ord = await one(`select id from orders where order_no=$1`, [no]);

  const asUser = await call(u.jar, "POST", "/api/admin/orders", { orderId: ord.id, action: "approve", receivedCents: 59900 });
  check("Yönetici olmayan onaylayamaz (403)", asUser.status === 403);
  const mismatch = await call(admin.jar, "POST", "/api/admin/orders", { orderId: ord.id, action: "approve", receivedCents: 100 });
  check("Gelen tutar uyuşmazsa uyarı (409) ve aktivasyon yok", mismatch.status === 409 && (await subs(u.id)).length === 0);
  const a1 = await call(admin.jar, "POST", "/api/admin/orders", { orderId: ord.id, action: "approve", receivedCents: 59900 });
  const a2 = await call(admin.jar, "POST", "/api/admin/orders", { orderId: ord.id, action: "approve", receivedCents: 59900 });
  check("Yönetici onayı → abonelik açıldı", a1.status === 200 && (await subs(u.id, "tam-erisim")).length === 1);
  check("Çift onay → hâlâ tek abonelik ve tek ödeme", a2.status === 200 && (await subs(u.id, "tam-erisim")).length === 1 && (await one(`select count(*)::int c from payments where user_id=$1`, [u.id])).c === 1);
  check("Onay e-postası gitti", Boolean(await waitMail(u.email, "hesap/abonelik", 0, 30)));

  const u2 = await makeUser();
  const c2 = await call(u2.jar, "POST", "/api/orders", { planSlug: "tam-erisim", provider: "bank", accepted: true });
  const fd3 = new FormData(); fd3.set("senderName", "X Y"); fd3.set("amount", "599"); fd3.set("paidAt", "2026-12-14T10:00");
  await call(u2.jar, "POST", `/api/orders/${c2.json.orderNo}/notify`, fd3);
  const o2 = await one(`select id from orders where order_no=$1`, [c2.json.orderNo]);
  const rej = await call(admin.jar, "POST", "/api/admin/orders", { orderId: o2.id, action: "reject", note: "Tutar eksik" });
  check("Reddedilen sipariş lisans açmaz", rej.status === 200 && (await subs(u2.id)).length === 0 && (await one(`select status from orders where id=$1`, [o2.id])).status === "failed");
  const lateApprove = await call(admin.jar, "POST", "/api/admin/orders", { orderId: o2.id, action: "approve", receivedCents: 59900 });
  check("Reddedilmiş siparişin sonradan onayı aktivasyon yapmaz", (await subs(u2.id)).length === 0, String(lateApprove.status));
  const rejPaid = await call(admin.jar, "POST", "/api/admin/orders", { orderId: ord.id, action: "reject" });
  check("Ödenmiş sipariş reddedilemez", rejPaid.status === 409 && (await one(`select status from orders where id=$1`, [ord.id])).status === "paid");
}

sec("5) Kripto");
{
  const u = await makeUser();
  const c = await call(u.jar, "POST", "/api/orders", { planSlug: "tam-erisim", provider: "crypto", accepted: true });
  check("Kripto siparişi USD olarak sabitlendi", c.status === 200 && (await one(`select currency, amount_cents from orders where order_no=$1`, [c.json.orderNo])).currency === "USD", c.text.slice(0, 100));
  const page = await call(u.jar, "GET", `/odeme/siparis/${c.json.orderNo}`);
  check("Sayfa cüzdan adresi ve QR gösterir", page.text.includes("TXYZabcdefghijklmnopqrstuvwx123456") && page.text.includes("data:image/png"));
  const tx = "a".repeat(64);
  const f1 = new FormData(); f1.set("txid", tx); f1.set("network", "TRC20");
  const n1 = await call(u.jar, "POST", `/api/orders/${c.json.orderNo}/notify`, f1);
  check("TXID bildirimi → awaiting_review", n1.status === 200);
  const u2 = await makeUser();
  const c2 = await call(u2.jar, "POST", "/api/orders", { planSlug: "tam-erisim", provider: "crypto", accepted: true });
  const f2 = new FormData(); f2.set("txid", tx); f2.set("network", "TRC20");
  const n2 = await call(u2.jar, "POST", `/api/orders/${c2.json.orderNo}/notify`, f2);
  check("Aynı TXID ikinci siparişte reddedilir (409)", n2.status === 409, n2.text.slice(0, 100));
  const shortTx = new FormData(); shortTx.set("txid", "abc"); const n3 = await call(u2.jar, "POST", `/api/orders/${c2.json.orderNo}/notify`, shortTx);
  check("Geçersiz TXID reddedilir", n3.status === 400);
}

sec("6) Tek Oyun planı");
{
  const u = await makeUser();
  const paid = await q(`select id, slug from games where is_free=false and is_published=true order by sort_order limit 2`);
  const free = await one(`select id from games where is_free=true and is_published=true limit 1`);
  const noGame = await call(u.jar, "POST", "/api/orders", { planSlug: "tek-oyun", provider: "bank", accepted: true });
  check("Oyun seçmeden Tek Oyun siparişi reddedilir", noGame.status === 400);
  const freeGame = await call(u.jar, "POST", "/api/orders", { planSlug: "tek-oyun", provider: "bank", accepted: true, gameId: free.id });
  check("Ücretsiz oyun için Tek Oyun siparişi reddedilir", freeGame.status === 400);
  const c = await call(u.jar, "POST", "/api/orders", { planSlug: "tek-oyun", provider: "bank", accepted: true, gameId: paid[0].id });
  check("Tek Oyun siparişi oluştu", c.status === 200, c.text.slice(0, 120));
  const fd = new FormData(); fd.set("senderName", "A B"); fd.set("amount", "249"); fd.set("paidAt", "2026-12-14T10:00");
  await call(u.jar, "POST", `/api/orders/${c.json.orderNo}/notify`, fd);
  const o = await one(`select id, amount_cents from orders where order_no=$1`, [c.json.orderNo]);
  await call(admin.jar, "POST", "/api/admin/orders", { orderId: o.id, action: "approve", receivedCents: o.amount_cents });
  const items = await q(`select game_id, ends_at, source from library_items where user_id=$1`, [u.id]);
  check("YALNIZCA seçilen ücretli oyun lisanslandı", items.length === 1 && items[0].game_id === paid[0].id && items[0].source === "single" && items[0].ends_at, JSON.stringify(items));
  const other = await call(u.jar, "POST", "/api/library", { gameId: paid[1].id });
  check("Başka ücretli oyun eklenemez (402)", other.status === 402);
  const f = await call(u.jar, "POST", "/api/library", { gameId: free.id });
  check("Ücretsiz oyun eklenebilir", f.status === 200);
}

sec("7) Süre üst üste eklenir / deneme");
{
  const u = await makeUser();
  const mk = async () => {
    const c = await call(u.jar, "POST", "/api/orders", { planSlug: "tam-erisim", provider: "bank", accepted: true });
    const fd = new FormData(); fd.set("senderName", "A B"); fd.set("amount", "599"); fd.set("paidAt", "2026-12-14T10:00");
    await call(u.jar, "POST", `/api/orders/${c.json.orderNo}/notify`, fd);
    const o = await one(`select id from orders where order_no=$1`, [c.json.orderNo]);
    await call(admin.jar, "POST", "/api/admin/orders", { orderId: o.id, action: "approve", receivedCents: 59900 });
  };
  await mk();
  const first = (await subs(u.id, "tam-erisim"))[0];
  await mk();
  const after = await subs(u.id, "tam-erisim");
  const diffDays = (new Date(after[0].ends_at) - new Date(first.ends_at)) / 86400000;
  check("İkinci ödeme mevcut aboneliği UZATIR (tek satır, +süre)", after.length === 1 && Math.abs(diffDays - Number(first.ends_at ? (await one(`select duration_days d from plans where slug='tam-erisim'`)).d : 30)) < 0.01, `satır=${after.length} fark=${diffDays}`);
  const t = await call(u.jar, "POST", "/api/trial");
  check("Aktif ücretli abonelik varken deneme BAŞLATILAMAZ (409)", t.status === 409);
  check("Ücretli abonelik deneme isteğiyle iptal olmadı", (await subs(u.id, "tam-erisim"))[0].status === "active");

  const v = await makeUser();
  const t1 = await call(v.jar, "POST", "/api/trial");
  check("Doğrulanmış kullanıcı denemeyi başlatır", t1.status === 200 && (await subs(v.id, "deneme")).length === 1, t1.text.slice(0, 100));
  const t2 = await call(v.jar, "POST", "/api/trial");
  check("Deneme ömür boyu TEK (2. istek 409)", t2.status === 409 && (await subs(v.id, "deneme")).length === 1);
  // gmail takma adı ile deneme istismarı
  const alias1 = await makeUser({ emailOverride: "kotuniyet.kisi@gmail.com" });
  await call(alias1.jar, "POST", "/api/trial");
  const alias2 = await makeUser({ emailOverride: "kotuniyetkisi+yeni@gmail.com" });
  const ta = await call(alias2.jar, "POST", "/api/trial");
  check("Gmail nokta/+etiket takma adıyla ikinci deneme engellenir", ta.status === 409 && (await subs(alias2.id, "deneme")).length === 0, `${ta.status}`);
}

sec("8) Abonelik bitişi / iptal");
{
  const u = await makeUser();
  const c = await call(u.jar, "POST", "/api/orders", { planSlug: "tam-erisim", provider: "bank", accepted: true });
  const fd = new FormData(); fd.set("senderName", "A B"); fd.set("amount", "599"); fd.set("paidAt", "2026-12-14T10:00");
  await call(u.jar, "POST", `/api/orders/${c.json.orderNo}/notify`, fd);
  const o = await one(`select id from orders where order_no=$1`, [c.json.orderNo]);
  await call(admin.jar, "POST", "/api/admin/orders", { orderId: o.id, action: "approve", receivedCents: 59900 });
  const sub = (await subs(u.id, "tam-erisim"))[0];
  const cancel = await call(u.jar, "POST", "/api/account", { action: "cancel", subscriptionId: sub.id });
  const afterCancel = (await subs(u.id, "tam-erisim"))[0];
  check("İptal = yenilememe: cancel_at_period_end=true, durum hâlâ active", cancel.status === 200 && afterCancel.cancel_at_period_end === true && afterCancel.status === "active");
  const paidGame = await one(`select id from games where is_free=false and is_published=true limit 1`);
  await pg.query(`delete from library_items where user_id=$1 and game_id=$2`, [u.id, paidGame.id]);
  const stillOk = await call(u.jar, "POST", "/api/library", { gameId: paidGame.id });
  check("Dönem sonuna kadar erişim sürer (iptalden sonra da)", stillOk.status === 200);
  const items = await one(`select count(*)::int c, count(ends_at)::int e from library_items l join games g on g.id=l.game_id where l.user_id=$1 and g.is_free=false`, [u.id]);
  check("Ücretli oyun lisanslarının bitiş tarihi abonelik bitişine eşit (süresiz değil)", items.c > 0 && items.c === items.e);
  await pg.query(`update subscriptions set ends_at = now() - interval '1 day' where id=$1`, [sub.id]);
  await pg.query(`update library_items set ends_at = now() - interval '1 day' where user_id=$1 and ends_at is not null`, [u.id]);
  await pg.query(`delete from library_items where user_id=$1 and game_id=$2`, [u.id, paidGame.id]);
  const expired = await call(u.jar, "POST", "/api/library", { gameId: paidGame.id });
  check("Abonelik bitince ücretli oyun eklenemez (402)", expired.status === 402);
  const hesap = await call(u.jar, "GET", "/hesap/oyunlarim");
  check("Süresi biten lisanslar 'pasif' görünür (sayfa render oluyor)", hesap.status === 200);
}

sec("9) Kupon");
{
  const code = (n) => `K${n}${randomBytes(2).toString("hex").toUpperCase()}`;
  const mkCoupon = (body) => call(admin.jar, "POST", "/api/admin/coupons", body);
  const u = await makeUser();
  const c1 = code(1);
  await mkCoupon({ code: c1, percentOff: 20, perUserLimit: 1 });
  const v1 = await call(u.jar, "POST", "/api/coupons/validate", { planSlug: "tam-erisim", code: c1, provider: "bank" });
  check("Geçerli kupon: indirim sunucuda hesaplanır (%20 → 47920)", v1.status === 200 && v1.json.amountCents === 47920, v1.text.slice(0, 100));
  const exp = code(2);
  await mkCoupon({ code: exp, percentOff: 20 });
  await pg.query(`update coupons set expires_at = now() - interval '1 day' where code=$1`, [exp]);
  check("Süresi geçmiş kupon reddedilir", (await call(u.jar, "POST", "/api/coupons/validate", { planSlug: "tam-erisim", code: exp, provider: "bank" })).status === 400);
  const lim = code(3);
  await mkCoupon({ code: lim, percentOff: 20, maxRedemptions: 1 });
  await pg.query(`update coupons set redeemed_count = 1 where code=$1`, [lim]);
  check("Limiti dolmuş kupon reddedilir", (await call(u.jar, "POST", "/api/coupons/validate", { planSlug: "tam-erisim", code: lim, provider: "bank" })).status === 400);
  const wrongPlan = code(4);
  await mkCoupon({ code: wrongPlan, percentOff: 20, planSlugs: ["ajans"] });
  check("Plana uygun olmayan kupon reddedilir", (await call(u.jar, "POST", "/api/coupons/validate", { planSlug: "tam-erisim", code: wrongPlan, provider: "bank" })).status === 400);
  check("Pasif/olmayan kupon reddedilir", (await call(u.jar, "POST", "/api/coupons/validate", { planSlug: "tam-erisim", code: "YOKTUR", provider: "bank" })).status === 400);
  // aynı kullanıcı ikinci kez
  const o = await call(u.jar, "POST", "/api/orders", { planSlug: "tam-erisim", provider: "bank", accepted: true, couponCode: c1 });
  check("Kuponlu sipariş tutarı indirimli oluşur", (await one(`select amount_cents a from orders where order_no=$1`, [o.json.orderNo])).a === 47920);
  const fd = new FormData(); fd.set("senderName", "A B"); fd.set("amount", "479"); fd.set("paidAt", "2026-12-14T10:00");
  await call(u.jar, "POST", `/api/orders/${o.json.orderNo}/notify`, fd);
  const ord = await one(`select id from orders where order_no=$1`, [o.json.orderNo]);
  await call(admin.jar, "POST", "/api/admin/orders", { orderId: ord.id, action: "approve", receivedCents: 47920 });
  check("Kupon kullanımı YALNIZCA ödeme onayında sayılır", (await one(`select redeemed_count r from coupons where code=$1`, [c1])).r === 1);
  const again = await call(u.jar, "POST", "/api/coupons/validate", { planSlug: "tam-erisim", code: c1, provider: "bank" });
  check("Aynı kullanıcı kuponu ikinci kez kullanamaz", again.status === 400);
  // %100 kupon → ödeme sağlayıcısı atlanır
  const free100 = code(5);
  await mkCoupon({ code: free100, percentOff: 100 });
  const v = await makeUser();
  const fr = await call(v.jar, "POST", "/api/orders", { planSlug: "tam-erisim", provider: "bank", accepted: true, couponCode: free100 });
  check("%100 kupon: doğrudan etkinleşir (doğrulanmış e-posta şartıyla)", fr.status === 200 && (await subs(v.id, "tam-erisim")).length === 1, fr.text.slice(0, 120));
}

sec("10) Davet ödülü (+7 gün)");
{
  const inviter = await makeUser();
  const buy = async (u) => {
    const c = await call(u.jar, "POST", "/api/orders", { planSlug: "tam-erisim", provider: "bank", accepted: true });
    const fd = new FormData(); fd.set("senderName", "A B"); fd.set("amount", "599"); fd.set("paidAt", "2026-12-14T10:00");
    await call(u.jar, "POST", `/api/orders/${c.json.orderNo}/notify`, fd);
    const o = await one(`select id from orders where order_no=$1`, [c.json.orderNo]);
    await call(admin.jar, "POST", "/api/admin/orders", { orderId: o.id, action: "approve", receivedCents: 59900 });
  };
  await buy(inviter);
  const invEnds0 = new Date((await subs(inviter.id, "tam-erisim"))[0].ends_at);
  const invitee = await makeUser({ referredBy: inviter.code });
  check("Davet kodu kayıtta kaydedildi", (await one(`select referred_by r from users where id=$1`, [invitee.id])).r === inviter.code);
  const selfRef = await makeUser({ referredBy: "YOKKOD" });
  check("Geçersiz davet kodu sessizce yok sayılır", (await one(`select referred_by r from users where id=$1`, [selfRef.id])).r === null);
  const trial = await call(invitee.jar, "POST", "/api/trial");
  check("Deneme (ücretsiz) davet ödülü TETİKLEMEZ", trial.status === 200 && (await one(`select count(*)::int c from referral_rewards`)).c === 0);
  await pg.query(`delete from subscriptions where user_id=$1`, [invitee.id]); // deneme dönemi bitmiş gibi
  await buy(invitee);
  const rewards = await q(`select * from referral_rewards where invitee_id=$1`, [invitee.id]);
  check("İlk ücretli sipariş → 1 ödül kaydı", rewards.length === 1);
  const invEnds1 = new Date((await subs(inviter.id, "tam-erisim"))[0].ends_at);
  check("Davet edene +7 gün eklendi", Math.abs((invEnds1 - invEnds0) / 86400000 - 7) < 0.01);
  const inviteeSub = (await subs(invitee.id, "tam-erisim"))[0];
  const planDays = (await one(`select duration_days d from plans where slug='tam-erisim'`)).d;
  check("Davet edilene +7 gün eklendi", Math.abs((new Date(inviteeSub.ends_at) - new Date(inviteeSub.starts_at)) / 86400000 - (planDays + 7)) < 0.01);
  await buy(invitee);
  check("İkinci siparişte ÖDÜL YOK (tek sefer)", (await one(`select count(*)::int c from referral_rewards where invitee_id=$1`, [invitee.id])).c === 1);
  const inv2 = (await subs(inviter.id, "tam-erisim"))[0];
  check("Davet edenin süresi ikinci siparişte artmadı", Math.abs((new Date(inv2.ends_at) - invEnds1) / 86400000) < 0.01);
}

sec("11-13) Kayıt (doğrulamasız) / şifre sıfırlama");
{
  const since0 = mails.length;
  const u = await makeUser({ verify: false });
  check("Kayıtta kullanıcı doğrulanmış sayılır, doğrulama e-postası GİTMEZ", Boolean((await one(`select email_verified_at v from users where id=$1`, [u.id])).v) && !mails.slice(since0).some((m) => m.to.includes(u.email)));
  const order = await call(u.jar, "POST", "/api/orders", { planSlug: "tam-erisim", provider: "bank", accepted: true });
  check("Yeni kullanıcı doğrulama beklemeden sipariş verebilir", order.status === 200, order.text.slice(0, 100));
  const tr = await call((await makeUser()).jar, "POST", "/api/trial");
  check("Yeni kullanıcı doğrulama beklemeden deneme başlatır", tr.status === 200);
  const legacy = await makeUser();
  await pg.query(`update users set email_verified_at = null where id=$1`, [legacy.id]);
  const lo = await call(legacy.jar, "POST", "/api/orders", { planSlug: "tam-erisim", provider: "bank", accepted: true });
  check("Eski (doğrulanmamış kayıtlı) kullanıcı da engellenmez", lo.status === 200, lo.text.slice(0, 100));

  // şifre sıfırlama
  const r = await makeUser();
  const stale = { cookie: r.jar.cookie, ip: r.jar.ip }; // eski oturum
  check("Test ön koşulu: eski oturum başta AÇIK", await loggedIn(stale));
  const known = await call(newJar(), "POST", "/api/auth/forgot-password", { email: r.email });
  const unknown = await call(newJar(), "POST", "/api/auth/forgot-password", { email: "yok.boyle.biri@test.local" });
  check("Şifre sıfırlama: kayıtlı ve kayıtsız e-posta AYNI yanıtı alır", known.status === unknown.status && JSON.stringify(known.json) === JSON.stringify(unknown.json));
  const mail = await waitMail(r.email, "sifre-sifirla?token", 0, 40);
  const rt = /token=([A-Za-z0-9_-]+)/.exec(mail?.text ?? "")?.[1];
  check("Sıfırlama e-postası gitti, kayıtsız adrese e-posta GİTMEDİ", Boolean(rt) && !mails.some((m) => m.to.includes("yok.boyle.biri")));
  const rr = await call(newJar(), "POST", "/api/auth/reset-password", { token: rt, password: "yeniSifre9999" });
  check("Sıfırlama başarılı", rr.status === 200);
  const reuseR = await call(newJar(), "POST", "/api/auth/reset-password", { token: rt, password: "baskaSifre123" });
  check("Sıfırlama token'ı tek kullanımlık", reuseR.status === 400);
  check("Sıfırlama sonrası ESKİ OTURUM geçersiz", !(await loggedIn(stale)));
  const login = await call(newJar(), "POST", "/api/auth/login", { email: r.email, password: "yeniSifre9999" });
  check("Yeni şifreyle giriş yapılır", login.status === 200);
  const short = await call(newJar(), "POST", "/api/auth/reset-password", { token: rt, password: "kisa" });
  check("Kısa şifre reddedilir", short.status === 400);

  // şifre değişince diğer oturumlar kapanır
  const p = await makeUser();
  const other = newJar(); await call(other, "POST", "/api/auth/login", { email: p.email, password: "sifre12345" });
  check("Test ön koşulu: ikinci oturum başta AÇIK", await loggedIn(other));
  const pw = await call(p.jar, "PATCH", "/api/account", { name: "Yeni Ad", email: p.email, password: "sifre12345", newPassword: "digerSifre1234" });
  const otherOpen = await loggedIn(other);
  const meOpen = await loggedIn(p.jar);
  check("Şifre değişince DİĞER oturum kapanır, mevcut oturum açık kalır", pw.status === 200 && !otherOpen && meOpen, `patch=${pw.status} diğer=${otherOpen} mevcut=${meOpen}`);

  // e-posta değiştirme
  const ce = await makeUser();
  const since2 = mails.length;
  const chg = await call(ce.jar, "PATCH", "/api/account", { name: "Test", email: "yeni.adres@test.local" });
  check("E-posta değişimi: eski e-posta doğrulanana kadar GEÇERLİ kalır", chg.status === 200 && chg.json.emailChangePending === true && (await one(`select email e from users where id=$1`, [ce.id])).e === ce.email);
  const cm = await waitMail("yeni.adres@test.local", "dogrula?token", since2);
  const ct = tokenFrom(cm);
  const cv = await call(newJar(), "POST", "/api/auth/verify-email", { token: ct, type: "change" });
  const after = await one(`select email e, email_verified_at v from users where id=$1`, [ce.id]);
  check("Yeni adres doğrulanınca e-posta değişir", cv.status === 200 && after.e === "yeni.adres@test.local" && Boolean(after.v));
}

sec("14) Hesap devralma (claim) kapatıldı / lisans taşıma");
{
  const victim = await makeUser();
  const c = await call(victim.jar, "POST", "/api/orders", { planSlug: "tam-erisim", provider: "bank", accepted: true });
  const fd = new FormData(); fd.set("senderName", "A B"); fd.set("amount", "599"); fd.set("paidAt", "2026-12-14T10:00");
  await call(victim.jar, "POST", `/api/orders/${c.json.orderNo}/notify`, fd);
  const o = await one(`select id from orders where order_no=$1`, [c.json.orderNo]);
  await call(admin.jar, "POST", "/api/admin/orders", { orderId: o.id, action: "approve", receivedCents: 59900 });
  const attacker = await makeUser();
  const claim = await call(attacker.jar, "POST", "/api/account", { action: "claim", email: victim.email });
  check("Eski 'claim' (yalnızca e-posta) KAPALI", claim.status === 400 && (await subs(attacker.id)).length === 0 && (await subs(victim.id, "tam-erisim")).length === 1);
  const noPass = await call(attacker.jar, "POST", "/api/account", { action: "transfer", email: victim.email });
  check("Şifresiz taşıma reddedilir", noPass.status === 400 && (await subs(victim.id, "tam-erisim")).length === 1);
  const wrong = await call(attacker.jar, "POST", "/api/account", { action: "transfer", email: victim.email, password: "yanlis-sifre" });
  check("Yanlış şifreyle taşıma reddedilir (401)", wrong.status === 401 && (await subs(victim.id, "tam-erisim")).length === 1);
  const good = await call(attacker.jar, "POST", "/api/account", { action: "transfer", email: victim.email, password: "sifre12345" });
  check("Kaynak hesabın e-postası + ŞİFRESİYLE taşıma çalışır", good.status === 200 && (await subs(attacker.id, "tam-erisim")).length === 1 && (await subs(victim.id, "tam-erisim")).length === 0);
  check("Taşıma denetim kaydına yazıldı", (await one(`select count(*)::int c from audit_logs where action='license.transfer'`)).c >= 1);
}

sec("15-19) Güvenlik");
{
  const lg = await call(newJar(), "POST", "/api/admin/login", { password: "tikbox2026" });
  check("tikbox2026 ile admin girişi imkânsız (rota yok)", lg.status === 404 || lg.status === 405);
  const user = await makeUser();
  const g1 = await call(user.jar, "POST", "/api/admin/games", { title: "Hack", slug: "hack-oyunu" });
  const g2 = await call(newJar(), "POST", "/api/admin/games", { title: "Hack", slug: "hack-oyunu" });
  check("role='user' → /api/admin/games 403", g1.status === 403 && g2.status === 403);
  const g3 = await call(admin.jar, "POST", "/api/admin/games", { title: "Test Oyunu Yonetici", slug: "test-oyunu-yonetici", category: "Test", description: "Test oyunu açıklaması yeterince uzun", isFree: true, isPublished: true });
  check("Yönetici oyun ekleyebilir", g3.status === 200, g3.text.slice(0, 100));
  for (const path of ["/api/admin/orders", "/api/admin/coupons", "/api/admin/payment-settings"]) {
    const r = await call(user.jar, "POST", path, {});
    if (r.status !== 403) check(`${path} yetkisiz`, false, String(r.status));
  }
  check("Admin API'leri (orders/coupons/payment-settings) role=user için 403", true);
  const adminPage = await call(user.jar, "GET", "/admin");
  check("/admin sayfası yönetici olmayana içerik göstermez", adminPage.status === 200 && !adminPage.text.includes("TikBox kontrol paneli") && adminPage.text.includes("Yönetici yetkisi"));
  const anon = await call(newJar(), "GET", "/admin");
  check("/admin girişsiz → giriş sayfasına yönlendirir", anon.status >= 300 && anon.status < 400);

  const demo = await call(newJar(), "POST", "/api/auth/login", { email: "demo@tikbox.tr", password: "tikbox123" });
  check("Boş veritabanında demo@tikbox.tr ile giriş BAŞARISIZ", demo.status === 401);

  // oturum token'ı DB'de özet
  const sess = await one(`select token from sessions where user_id=$1 limit 1`, [user.id]);
  const rawCookie = user.jar.cookie.split("=")[1];
  check("Oturum anahtarı DB'de SHA-256 özeti (çerezdeki ham değer değil)", sess.token !== rawCookie && sess.token.length === 64);

  // hız sınırı: giriş
  const target = (await makeUser()).email;
  const jar = newJar();
  const statuses = [];
  for (let i = 0; i < 6; i += 1) statuses.push((await call(jar, "POST", "/api/auth/login", { email: target, password: "yanlis" + i })).status);
  check("5 yanlış girişten sonra 6. deneme 429", statuses.slice(0, 5).every((s) => s === 401) && statuses[5] === 429, statuses.join(","));
  const retry = await call(jar, "POST", "/api/auth/login", { email: target, password: "yanlis9" });
  check("429 yanıtında Retry-After başlığı var", retry.status === 429 && Number(retry.headers.get("retry-after")) > 0);
  const okLogin = await call(newJar(), "POST", "/api/auth/login", { email: target, password: "sifre12345" });
  check("Farklı IP'den doğru şifre (kilit yalnızca IP+e-posta çiftine)", okLogin.status === 200);
  // kayıt sınırı
  const sj = newJar(); const sstat = [];
  for (let i = 0; i < 6; i += 1) sstat.push((await call(sj, "POST", "/api/auth/signup", { name: "Spam Kayit", email: `spam${i}${Date.now()}@test.local`, password: "sifre12345" })).status);
  check("Kayıt hız sınırı: aynı IP'den 6. kayıt 429", sstat.slice(0, 5).every((s) => s === 200) && sstat[5] === 429, sstat.join(","));
  // destek
  const dj = newJar(); const dstat = [];
  for (let i = 0; i < 6; i += 1) dstat.push((await call(dj, "POST", "/api/support", { name: "S", email: "s@s.com", topic: "Genel", message: "mesaj mesaj mesaj mesaj" })).status);
  check("Destek formu hız sınırlı (6. istek 429)", dstat[5] === 429, dstat.join(","));
  // events
  const ev0 = await call(newJar(), "POST", "/api/events", { handle: "bot", type: "gift", message: "spam" });
  const ev1 = await call(user.jar, "POST", "/api/events", { handle: "bot", type: "gift", message: "spam" });
  check("Girişsiz ve normal kullanıcı /api/events POST → 403", ev0.status === 403 && ev1.status === 403);
  const ev2 = await call(admin.jar, "POST", "/api/events", { handle: "yonetici", type: "comment", message: "test" });
  check("Yönetici /api/events yazabilir", ev2.status === 200);

  // başkasının siparişi
  const a = await makeUser(); const b = await makeUser();
  const oa = await call(a.jar, "POST", "/api/orders", { planSlug: "tam-erisim", provider: "bank", accepted: true });
  const peek = await call(b.jar, "GET", `/api/orders/${oa.json.orderNo}`);
  const peekPage = await call(b.jar, "GET", `/odeme/siparis/${oa.json.orderNo}`);
  const cancelOther = await call(b.jar, "POST", `/api/orders/${oa.json.orderNo}/cancel`);
  const notifyOther = await call(b.jar, "POST", `/api/orders/${oa.json.orderNo}/notify`, (() => { const f = new FormData(); f.set("senderName", "B"); return f; })());
  check("Başka kullanıcının siparişi: API 404, sayfa 404, iptal 404, bildirim 404", peek.status === 404 && peekPage.status === 404 && cancelOther.status === 404 && notifyOther.status === 404, `${peek.status}/${peekPage.status}/${cancelOther.status}/${notifyOther.status}`);
  const own = await call(a.jar, "GET", `/api/orders/${oa.json.orderNo}`);
  check("Kendi siparişi sorgulanabilir", own.status === 200 && own.json.order.status === "awaiting_payment");

  // eşzamanlı kayıt
  const email = `yaris${Date.now()}@test.local`;
  const [r1, r2] = await Promise.all([
    call(newJar(), "POST", "/api/auth/signup", { name: "Yaris Bir", email, password: "sifre12345" }),
    call(newJar(), "POST", "/api/auth/signup", { name: "Yaris Iki", email, password: "sifre12345" }),
  ]);
  const st = [r1.status, r2.status].sort();
  check("Eşzamanlı aynı e-posta kaydı: biri 200, diğeri 409, 500 YOK", st[0] === 200 && st[1] === 409, st.join(","));
  check("Kısa şifre reddedilir (8 karakter)", (await call(newJar(), "POST", "/api/auth/signup", { name: "Kisa Sifre", email: `k${Date.now()}@test.local`, password: "1234567" })).status === 400);

  // Webhook uçları çerezsiz çalışır, ama imzasız çalışmaz
  const noSig = await fetch(BASE + "/api/webhooks/stripe", { method: "POST", body: "{}" });
  check("Stripe webhook imzasız → 400", noSig.status === 400);

  // güvenlik başlıkları
  const home = await fetch(BASE + "/");
  const h = home.headers;
  check("Güvenlik başlıkları (HSTS, nosniff, CSP, X-Frame-Options)", h.get("strict-transport-security") && h.get("x-content-type-options") === "nosniff" && h.get("content-security-policy")?.includes("frame-src https://www.paytr.com") && h.get("x-frame-options") === "SAMEORIGIN");
  const homeText = await home.text();
  check("Landing'de uydurma sayılar YOK (8.600, 242.067.638, 127 oyun)", !/8\.?600|242\.067\.638|127 oyun/.test(homeText));
  const lp = await call(newJar(), "GET", "/giris");
  check("Giriş sayfasında demo hesap bilgisi YOK", !/tikbox123|demo@tikbox/.test(lp.text));
  const odeme = await call(newJar(), "GET", "/odeme?plan=tam-erisim");
  check("/odeme girişsiz → girişe yönlendirir", odeme.status >= 300 && odeme.status < 400);
  const vu = await makeUser();
  const op = await call(vu.jar, "GET", "/odeme?plan=tam-erisim");
  check("Ödeme sayfası: kart alanı YOK (kart verisi sunucuya uğramaz), yöntemler listelenir", op.status === 200 && !/cardNumber|card-number|CVV/i.test(op.text) && op.text.includes("Havale"), String(op.status));
  const eksikKapak = await call(newJar(), "GET", "/oyunlar");
  check("Oyunlar sayfası render oluyor (kapak yedekli)", eksikKapak.status === 200);
}

sec("TikBox altyapısı: oyun oturumları (/live/<token>)");
{
  const u = await makeUser();
  const o = await makeUser();
  const none = await call(u.jar, "POST", "/api/sessions", { action: "create", libraryItemId: "00000000-0000-0000-0000-000000000000" });
  check("Lisansı olmayan oturum açamaz (404)", none.status === 404);
  const anon = await call(newJar(), "POST", "/api/sessions", { action: "create" });
  check("Girişsiz oturum işlemi 401", anon.status === 401);

  const tr = await call(u.jar, "POST", "/api/trial");
  check("Deneme başlatıldı (oturum testi için)", tr.status === 200, String(tr.status));
  const item = await one(`select l.id from library_items l join games g on g.id=l.game_id where l.user_id=$1 and g.slug='bas-gaza'`, [u.id]);
  check("BAS GAZA lisansı kütüphanede", Boolean(item));

  const c1 = await call(u.jar, "POST", "/api/sessions", { action: "create", libraryItemId: item.id });
  check("Oturum oluşturuldu, /live/<token> adresi döndü", c1.status === 200 && /\/live\/[A-Za-z0-9_-]{16,}$/.test(c1.json?.session?.liveUrl ?? ""), c1.text);
  const c2 = await call(u.jar, "POST", "/api/sessions", { action: "create", libraryItemId: item.id });
  check("Oturum sınırı (tek lisans = 1 oturum) aşılamaz (409)", c2.status === 409, String(c2.status));

  const sid = c1.json.session.id;
  const token = c1.json.session.token;
  const stoppedPage = await call(newJar(), "GET", `/live/${token}`);
  check("Yayın sayfası herkese açık, menüsüz, 'durduruldu' gösterir", stoppedPage.status === 200 && stoppedPage.text.includes("Oturum durduruldu") && !stoppedPage.text.includes("Giriş yap"), String(stoppedPage.status));

  const steal = await call(o.jar, "POST", "/api/sessions", { action: "start", sessionId: sid });
  check("Başkasının oturumunu başlatamaz (404)", steal.status === 404);
  const st = await call(u.jar, "POST", "/api/sessions", { action: "start", sessionId: sid });
  check("Oturum başlatıldı", st.status === 200 && st.json?.session?.status === "running");
  const runPage = await call(newJar(), "GET", `/live/${token}`);
  check("Çalışan oturum: motor yoksa bekleme ekranı", runPage.status === 200 && runPage.text.includes("Oyun motoru bağlandığında"));
  const bad = await call(newJar(), "GET", "/live/kisa");
  check("Geçersiz/yanlış token 404", bad.status === 404);

  await pg.query(`update library_items set ends_at = now() - interval '1 day' where id=$1`, [item.id]);
  const expired = await call(u.jar, "POST", "/api/sessions", { action: "stop", sessionId: sid });
  const restart = await call(u.jar, "POST", "/api/sessions", { action: "start", sessionId: sid });
  const expPage = await call(newJar(), "GET", `/live/${token}`);
  check("Süresi dolan lisans: durdurulabilir, başlatılamaz (403), yayın sayfası 'lisans süresi dolmuş'", expired.status === 200 && restart.status === 403 && expPage.text.includes("Lisans süresi dolmuş"), `${expired.status}/${restart.status}`);

  const hp = await call(u.jar, "GET", "/hesap/oyunlarim");
  check("Oyunlarım sayfasında oturum paneli görünür", hp.status === 200 && hp.text.includes("Yayın oturumları"));
  const del = await call(u.jar, "POST", "/api/sessions", { action: "delete", sessionId: sid });
  check("Oturum silindi → yayın linki 404", del.status === 200 && (await call(newJar(), "GET", `/live/${token}`)).status === 404);

  const health = await call(newJar(), "GET", "/api/health");
  check("/api/health: db bilgisi + göç durumu", health.status === 200 && health.json?.migrations?.gameSessions === true && health.json?.db?.provider, health.text.slice(0, 200));
}

sec("Mail & kayıt");
{
  check("SMTP üzerinden e-posta gönderimi çalışıyor", mails.length > 5);
}

sec("Canlı izleyici sayısı");
{
  await pg.query(`insert into live_streamers (handle, viewers) values ('e2e_yayinci', 0)`);
  const feed = async () => (await fetch(`${BASE}/api/streamers`)).json();
  const mine = (f) => f.streamers.find((s) => s.handle === "e2e_yayinci");
  await sleep(1100);
  let before = viewerCalls;
  const burst = await Promise.all([feed(), feed(), feed(), feed()]);
  check("Eşzamanlı istekler tek API çağrısı yapar", viewerCalls - before === 1, String(viewerCalls - before));
  const fresh = await feed();
  check("Sayı API'den güncellenir", fresh.status === "ok" && mine(fresh)?.viewers === 321, JSON.stringify(burst[0]));
  viewerDown = true;
  await sleep(1100);
  const down = await feed();
  check("API kesilince son geçerli sayı korunur, durum 'stale'", down.status === "stale" && mine(down)?.viewers === 321, JSON.stringify(down));
  await pg.query(`update live_streamers set viewers_updated_at = now() - interval '11 minutes' where handle='e2e_yayinci'`);
  check("10 dakikadan eski sayı gösterilmez", mine(await feed())?.viewers === null);
  viewerDown = false;
  await sleep(1100);
  const back = await feed();
  check("API düzelince durum ve sayı geri gelir", back.status === "ok" && mine(back)?.viewers === 321);
  const home = await (await fetch(BASE)).text();
  check("Ana sayfa yayıncı kartını gösterir", home.includes("e2e_yayinci"));
}


sec("Etkileşim sayaçları (Faz 1)");
{
  const TOKEN = "test-engagement-token-0123456789";
  const get = async () => { const r = await fetch(`${BASE}/api/engagement`); return { r, j: await r.json() }; };
  const post = (body, token = TOKEN) => fetch(`${BASE}/api/engagement`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });

  const empty = await get();
  check("Veri yokken GET: available=false, hepsi null (örnek değer uydurulmaz)", empty.j.ok && empty.j.available === false && Object.values(empty.j.totals).every((v) => v === null), JSON.stringify(empty.j));
  check("GET önbellek başlığı (kısa s-maxage)", /s-maxage=10/.test(empty.r.headers.get("cache-control") ?? ""));
  const homeEmpty = await (await fetch(BASE)).text();
  check("Ana sayfa: başlık TİKBOX markasıyla", homeEmpty.includes("YAYINCILARIN TİKBOX OYUNLARIYLA ALDIĞI ETKİLEŞİM") && !homeEmpty.includes("TİKMAX"));
  check("Ana sayfa: veri yokken '—' ve bilgi notu, sahte rakam yok", homeEmpty.includes("Veriler toplanıyor") && homeEmpty.includes("Toplam Beğeni") && homeEmpty.includes("Toplam Yorum") && homeEmpty.includes("Yeni Takipçi"));

  check("Token olmadan POST → 401", (await post({ batchId: "batch-0001", source: "test", likes: 1 }, null)).status === 401);
  check("Yanlış token → 401", (await post({ batchId: "batch-0001", source: "test", likes: 1 }, "yanlis-token-yanlis-token")).status === 401);
  check("Hiçbir şey yazılmadı", (await one(`select count(*)::int c from engagement_batches`)).c === 0);
  check("Geçersiz batchId → 400", (await post({ batchId: "kisa", source: "test", likes: 1 })).status === 400);
  check("Negatif değer → 400", (await post({ batchId: "batch-neg-1", source: "test", likes: -5 })).status === 400);
  check("Ondalıklı değer → 400", (await post({ batchId: "batch-flt-1", source: "test", likes: 1.5 })).status === 400);
  check("Metin değer → 400", (await post({ batchId: "batch-str-1", source: "test", likes: "12" })).status === 400);
  check("Aşırı büyük değer → 400", (await post({ batchId: "batch-big-1", source: "test", likes: 2_000_000_000 })).status === 400);
  check("Alan yok → 400", (await post({ batchId: "batch-non-1", source: "test" })).status === 400);

  const first = await (await post({ batchId: "batch-0001", source: "oyun-motoru", likes: 247_395_261 })).json();
  check("Geçerli paket işlenir", first.ok && first.applied === true && first.totals.likes === 247_395_261, JSON.stringify(first));
  check("Gönderilmeyen metrik hâlâ null (veri yok)", first.totals.comments === null && first.totals.followers === null);
  const homePartial = await (await fetch(BASE)).text();
  check("Ana sayfa (SSR) gerçek sayıyı Türkçe biçimde içerir: 247.395.261", homePartial.includes("247.395.261"));

  const again = await (await post({ batchId: "batch-0001", source: "oyun-motoru", likes: 247_395_261 })).json();
  check("Aynı batchId tekrarı toplamı artırmaz (idempotent)", again.applied === false && again.totals.likes === 247_395_261);

  const burst = await Promise.all(Array.from({ length: 6 }, () => post({ batchId: "batch-race-1", source: "oyun-motoru", likes: 10, comments: 5, followers: 2 }).then((r) => r.json())));
  check("Eşzamanlı aynı paket yalnızca bir kez uygulanır", burst.filter((b) => b.applied).length === 1, JSON.stringify(burst.map((b) => b.applied)));
  const sum = (await get()).j;
  check("Toplamlar doğru (likes +10, comments 5, followers 2)", sum.totals.likes === 247_395_271 && sum.totals.comments === 5 && sum.totals.followers === 2, JSON.stringify(sum.totals));
  check("available=true ve updatedAt dolu", sum.available === true && Boolean(sum.updatedAt));
  await post({ batchId: "batch-0002", source: "oyun-motoru", comments: 9_064_035, followers: 312_541 });
  const big = (await get()).j;
  check("Artışlar birikir (yorum 9.064.040, takipçi 312.543)", big.totals.comments === 9_064_040 && big.totals.followers === 312_543, JSON.stringify(big.totals));
  const homeAll = await (await fetch(BASE)).text();
  check("Ana sayfa üç sayıyı da gösterir", homeAll.includes("247.395.271") && homeAll.includes("9.064.040") && homeAll.includes("312.543"));
  check("Veri varken bilgi notu 'Veriler toplanıyor' kalktı", !homeAll.includes("Veriler toplanıyor"));
  check("Sayaç bileşeni sabit HTML değil: veri DB'den", (await one(`select count(*)::int c from engagement_stats`)).c === 3);
}

/* ------------------------- özet ------------------------- */
const failed = results.filter((r) => !r.ok);
console.log(`\n=========== ÖZET: ${results.length - failed.length}/${results.length} başarılı ===========`);
for (const f of failed) console.log(`❌ [${f.section}] ${f.name}`);
const serverErrors = appLog.split("\n").filter((l) => /Error|⨯|unhandled/i.test(l) && !/expected|test/i.test(l)).slice(0, 8);
if (serverErrors.length) console.log("\nSunucu günlüğünde hata satırları:\n" + serverErrors.join("\n"));
await cleanup();
process.exit(failed.length ? 1 : 0);
