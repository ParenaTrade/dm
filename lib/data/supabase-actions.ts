/**
 * FAZ 5 — API rota yazımlarının Supabase karşılıkları.
 *
 *  * Yazma yetkinin nihai sınırı RLS + dv_* RPC'leridir; bu dosya yalnızca
 *    doğrulama (sunucu) + PostgREST/RPC çağrısı katmanıdır.
 *  * Roller küçük harf saklanır; actor bilgisi lib/authz.ts'ten gelir (sunucu).
 *  * RPC hataları Türkçe mesajla 400 döner (eski jsonError mesajlarıyla aynı metin).
 *  * Finansal değerler istemciden SUNUCUDA sınırırlanır (eski rotalarla aynı).
 */
import { geocodeAddress } from "@/lib/geocode";
import { decryptKey, encryptKey, generate, isProvider, llmSecretConfigured, LLM_PROVIDERS } from "@/lib/llm";
import { validCoord, haversineKm } from "@/lib/geodist";
import { buildSuggestions, computeResilience, sanitizeCompetitors, type GrowthProfileIn, type SuggestionHistory } from "@/lib/growth-engine";
import { createClient } from "@/lib/supabase/server";
import { trackEvent, logAudit } from "@/lib/queries";
import { slugify } from "@/lib/money";
import { randomBytes } from "node:crypto";
import { buildOutboundUrl, slugifyTr, validateNetworkInput, validateOfferInput } from "@/lib/affiliate";
import { getSessionUser, type BusinessActorLite, type SessionUserLite } from "@/lib/authz";
import { generateAdVariants, generateSocial, generateStory, generateVideoScript, type BusinessSnapshot } from "@/lib/ai";
import { growthAlternative, growthTaskTemplate, type ExistingRec, type GrowthExtras, type GrowthPlan } from "@/lib/growth";
import { validateCampaignPayload } from "@/lib/campaignRules";
import { geminiDiagnostics } from "@/lib/aiGemini";
import { SLOT_BY_KEY, STORE_BUCKET, storePathOfUrl, urlMatchesStorePath, validStorePath } from "@/lib/siteMedia";
import { isValidKdvRate, normalizeSectorKey, roundRate } from "@/lib/kdv";

type Row = Record<string, unknown>;

async function sb() {
  return await createClient();
}

export class ActionError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Supabase-js hatasını ActionError'a çevirir (mesaj RPC/RLS'ten gelir). */
/** Boş / null / geçersiz → null; aksi halde [min,max] aralığına sıkıştırılmış tam sayı. */
function nullableInt(v: unknown, min: number, max: number): number | null {
  if (v === null || v === undefined || v === "") return null;
  const x = Math.trunc(Number(v));
  if (!Number.isFinite(x)) return null;
  return Math.min(max, Math.max(min, x));
}

function fail(error: { message: string } | null, fallback = "İşlem tamamlanamadı."): never {
  throw new ActionError(400, error?.message || fallback);
}

/** Yüzeysel snake_case → camelCase (eski Drizzle satır şekline yakın çıktı). */
function cam(row: Row | null): Row | null {
  if (!row) return null;
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) out[k.replace(/_([a-z])/g, (_, c) => c.toUpperCase())] = v;
  return out;
}

/* ================================================================== *
 * FAZ 12D — medya yardımcıları (kapak / galeri / storyboard sahnesi)
 * ================================================================== */

const MEDIA_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** FAZ 12D — video_assets.scenes[idx].image günceller (diğer sahne alanları korunur).
 *  Yetki: RLS (işletme üyesi kendi satırı; admin tüm satırlar — bkz. migration 0003). */
async function setSceneImage(client: Awaited<ReturnType<typeof sb>>, videoId: string, index: number, image: string | null) {
  if (!MEDIA_UUID_RE.test(videoId)) throw new ActionError(400, "Geçersiz video kimliği.");
  const { data: row, error } = await client.from("video_assets").select("id, scenes").eq("id", videoId).maybeSingle();
  if (error) fail(error);
  if (!row) throw new ActionError(404, "Video bulunamadı.");
  const scenes = Array.isArray(row.scenes) ? [...(row.scenes as Row[])] : [];
  if (index >= scenes.length) throw new ActionError(404, "Sahne bulunamadı.");
  scenes[index] = { ...(scenes[index] as Row), image };
  const { error: e2 } = await client.from("video_assets").update({ scenes }).eq("id", videoId);
  if (e2) fail(e2);
}

/** FAZ 12D — public URL'den business-media object yolunu çözer (dosya temizliği için). */
function mediaPathOf(url: string): string | null {
  const p = String(url ?? "").split("/object/public/business-media/")[1] ?? "";
  return p && !p.includes("..") && p.length <= 300 ? p : null;
}

/* ================================================================== *
 * QR / KAMPANYA KULLANIMI — tüm geçişler dv_* RPC'leriyledir
 * ================================================================== */

export async function qrScan(code: string) {
  const client = await sb();
  const { data, error } = await client.rpc("dv_qr_scan", { p_code: code });
  if (error) fail(error);
  return Response.json(data as Row);
}

export async function qrSubmit(usageId: string, basket: number | null) {
  const client = await sb();
  const { data, error } = await client.rpc("dv_qr_submit", {
    p_usage_id: usageId,
    p_basket: basket ?? null,
  });
  if (error) fail(error);
  return Response.json(data as Row);
}

/* ================================================================== *
 * FAZ 10 — "İşletme Aç" öz-kayıtı (dv_business_signup RPC)
 * ================================================================== */
export async function openBusinessAction(body: Row) {
  const u = await getSessionUser();
  if (!u) throw new ActionError(401, "Giriş yapmalısınız.");
  if (u.role === "ADMIN") throw new ActionError(403, "Yönetici hesapları işletme açamaz.");

  const name = String(body.name ?? "").trim();
  const category = String(body.category ?? "").trim();
  const district = String(body.district ?? "").trim();
  const city = String(body.city ?? "").trim();
  const address = String(body.address ?? "").trim();
  const phone = String(body.phone ?? "").trim();
  const description = String(body.description ?? "").trim();

  // Doğrulama — RPC içindekiyle AYNI sınırlar (çift katman).
  if (name.length < 2 || name.length > 120) throw new ActionError(400, "İşletme adı 2-120 karakter olmalı.");
  if (category.length < 2 || category.length > 60) throw new ActionError(400, "Kategori 2-60 karakter olmalı.");
  if (district.length < 2 || district.length > 60) throw new ActionError(400, "İlçe 2-60 karakter olmalı.");
  if ((city || "İstanbul").length > 60) throw new ActionError(400, "İl en fazla 60 karakter olabilir.");
  if (address.length < 5 || address.length > 240) throw new ActionError(400, "Adres 5-240 karakter olmalı.");
  if (phone && (phone.length < 7 || phone.length > 20 || !/^[0-9+() -]+$/.test(phone)))
    throw new ActionError(400, "Telefon geçerli değil.");
  if (description.length > 400) throw new ActionError(400, "Açıklama en fazla 400 karakter olabilir.");

  const client = await sb();
  const { data, error } = await client.rpc("dv_business_request", {
    p_name: name,
    p_category: category,
    p_district: district,
    p_city: city || "İstanbul",
    p_address: address,
    p_phone: phone || null,
    p_description: description || null,
  });
  if (error) fail(error);
  return Response.json({ ok: true, request: data });
}

export async function qrVerifyReject(
  actor: BusinessActorLite,
  opts: { usageId: string; action: "verify" | "reject"; basket: number | null; discount: number | null; note: string | null }
) {
  const client = await sb();
  const { data, error } = await client.rpc("dv_qr_verify", {
    p_usage_id: opts.usageId,
    p_action: opts.action,
    p_basket: opts.basket ?? null,
    p_discount: opts.discount ?? null,
    p_note: opts.note ?? null,
  });
  if (error) fail(error);
  return Response.json({ ...(data as Row), actor: actor.email });
}

export async function qrCancel(actor: BusinessActorLite, usageId: string, note: string | null) {
  const client = await sb();
  const { data, error } = await client.rpc("dv_qr_cancel", { p_usage_id: usageId, p_note: note });
  if (error) fail(error);
  return Response.json(data as Row);
}

export async function bonusRedeem(user: SessionUserLite, bonusId: string, usageId: string | null) {
  const client = await sb();
  const { data, error } = await client.rpc("dv_bonus_redeem", { p_bonus_id: bonusId, p_usage_id: usageId });
  if (error) fail(error);
  return Response.json({ ...(data as Row), ok: true });
}

/** GET /api/qr?code= — kampanya bilgisi (herkese açık RLS). */
export async function qrGet(code: string) {
  const client = await sb();
  const { data: qr } = await client.from("qr_codes").select("*").eq("code", code).limit(1).maybeSingle();
  let campaign: Row | null = null;
  if (qr?.campaign_id) {
    const { data } = await client.from("campaigns").select("*").eq("id", str(qr.campaign_id)).limit(1).maybeSingle();
    campaign = data;
  }
  if (!campaign) {
    const { data } = await client.from("campaigns").select("*").eq("code", code).limit(1).maybeSingle();
    campaign = data;
  }
  if (!campaign) throw new ActionError(404, "Kod bulunamadı.");
  const { data: biz } = await client.from("businesses").select("*").eq("id", str(campaign.business_id)).limit(1).maybeSingle();
  const c = campaign;
  const b = biz ?? {};
  return Response.json({
    ok: true,
    campaign: {
      id: c.id,
      code: c.code,
      slug: c.slug,
      title: c.title,
      description: c.description,
      terms: c.terms,
      type: c.type,
      discountPercent: c.discount_percent,
      discountAmountCents: c.discount_amount_cents,
      minBasketCents: c.min_basket_cents,
      maxDiscountCents: c.max_discount_cents,
      currency: c.currency,
      startsAt: c.starts_at ?? null,
      endsAt: c.ends_at ?? null,
      timeStart: c.time_start,
      timeEnd: c.time_end,
      days: (c.days as number[]) ?? [],
      eligibleItems: (c.eligible_items as string[]) ?? [],
      exclusions: (c.exclusions as string[]) ?? [],
      perCustomerLimit: c.per_customer_limit,
      usageLimit: c.usage_limit,
      businessName: (b as Row).name,
      businessSlug: (b as Row).slug,
      district: (b as Row).district,
      city: (b as Row).city,
      address: (b as Row).address,
    },
    qrCode: (qr?.code as string) ?? code,
  });
}

const str = (v: unknown) => String(v ?? "");

/* ================================================================== *
 * HESAP (/api/account)
 * ================================================================== */

export async function accountToggleSave(user: SessionUserLite, campaignId: string, save: boolean) {
  const client = await sb();
  if (save) {
    const { data: exists } = await client
      .from("saved_campaigns")
      .select("id")
      .eq("user_id", user.id)
      .eq("campaign_id", campaignId)
      .limit(1);
    if (!exists?.length) {
      const { error } = await client.from("saved_campaigns").insert({ user_id: user.id, campaign_id: campaignId });
      if (error && !error.message.includes("duplicate")) fail(error);
    }
    await trackEvent("campaign_saved", { campaignId, userId: user.id });
    return Response.json({ ok: true, saved: true });
  }
  await client.from("saved_campaigns").delete().eq("user_id", user.id).eq("campaign_id", campaignId);
  return Response.json({ ok: true, saved: false });
}

export async function accountToggleFollow(user: SessionUserLite, businessId: string, follow: boolean) {
  const client = await sb();
  if (follow) {
    const { data: exists } = await client
      .from("followed_businesses")
      .select("id")
      .eq("user_id", user.id)
      .eq("business_id", businessId)
      .limit(1);
    if (!exists?.length) {
      const { error } = await client.from("followed_businesses").insert({ user_id: user.id, business_id: businessId });
      if (error && !error.message.includes("duplicate")) fail(error);
    }
    await trackEvent("business_followed", { businessId, userId: user.id });
    return Response.json({ ok: true, following: true });
  }
  await client.from("followed_businesses").delete().eq("user_id", user.id).eq("business_id", businessId);
  return Response.json({ ok: true, following: false });
}

export async function accountReadNotification(user: SessionUserLite, id: string) {
  const client = await sb();
  await client.from("notifications").update({ read: true }).eq("id", id).eq("user_id", user.id);
  return Response.json({ ok: true });
}

export async function accountReadAll(user: SessionUserLite) {
  const client = await sb();
  await client.from("notifications").update({ read: true }).eq("user_id", user.id);
  return Response.json({ ok: true });
}

export async function accountPreferences(user: SessionUserLite, body: Row) {
  const client = await sb();
  const patch: Row = {};
  if (typeof body.name === "string" && body.name.trim().length >= 3) patch.name = body.name.trim().slice(0, 120);
  if (typeof body.phone === "string") patch.phone = body.phone.trim().slice(0, 40);
  if (typeof body.district === "string") patch.district = body.district.trim().slice(0, 80);
  // FAZ 12C-3 — teslimat adresi: sipariş formuna otomatik gelsin diye.
  if (typeof body.address === "string") patch.address = body.address.trim().slice(0, 300);
  if (["tr", "en", "ka"].includes(String(body.lang))) patch.lang = String(body.lang);
  if (["TRY", "USD", "GEL", "EUR"].includes(String(body.currency))) patch.currency = String(body.currency);
  if (typeof body.country === "string" && body.country.length === 2) patch.country = String(body.country).toUpperCase();
  if (!Object.keys(patch).length) throw new ActionError(400, "Güncellenecek alan yok.");
  // Kayıtlı adres değiştiyse konumu otomatik güncelle (başarısızsa eski konum silinir; sipariş anında yeniden çözülür).
  if (typeof patch.address === "string") {
    const g = patch.address ? await geocodeAddress(String(patch.address), { district: (patch.district as string) ?? null, country: (patch.country as string) ?? null }) : null;
    patch.lat = g?.lat ?? null;
    patch.lng = g?.lng ?? null;
  }

  // RLS: yalnızca kendi satırı; profiles_guard trigger rol/e-posta/davet değişikliğini reddeder.
  const { data, error } = await client.from("profiles").update(patch).eq("id", user.id).select("*").maybeSingle();
  if (error) fail(error);
  await logAudit(user.email, user.role, "PROFILE_UPDATED", "profiles", user.id, { fields: Object.keys(patch) });
  return Response.json({
    ok: true,
    user: {
      ...(cam(data as Row) as Row),
      role: String((data as Row)?.role ?? "customer").toUpperCase(),
      referralCode: (data as Row)?.referral_code,
      businessId: null,
    },
  });
}

export async function accountReportCampaign(user: SessionUserLite, campaignId: string, reason: string) {
  const client = await sb();
  const { error } = await client.from("notifications").insert({
    user_id: user.id,
    kind: "SYSTEM",
    title: "Bildirim alındı",
    body: "Kampanya bildirimin moderasyon ekibine iletildi. Sonuç e-posta ile paylaşılır.",
    link: "/kampanyalar",
  });
  if (error) fail(error);
  await logAudit(user.email, user.role, "CAMPAIGN_REPORTED", "campaigns", campaignId, { reason });
  return Response.json({ ok: true });
}

/* ================================================================== *
 * KAMPANYALAR (/api/campaigns)
 * ================================================================== */

export async function campaignsList(businessId: string | null) {
  const client = await sb();
  const q = client.from("campaigns").select("*").order("created_at", { ascending: false });
  const { data, error } = businessId ? await q.eq("business_id", businessId) : await q.limit(50);
  if (error) fail(error);
  return Response.json({ ok: true, campaigns: (data ?? []).map((r) => cam(r as Row)) });
}

function clamp(n: unknown, min: number, max: number, fallback = 0) {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, Math.round(v)));
}

/**
 * İSTEK (a): işletme sahibi işletme profilini EKSİKSİZ doldurmalı.
 * Zorunlu alanlar DB'de nullable → bu yardımcı kampanya OLUŞTURMA ve YAYINLAMA
 * isteklerinde sunucu tarafında zorlar; eksik alan varsa 422 ile durur.
 */
async function requireCompleteProfile(client: Awaited<ReturnType<typeof sb>>, businessId: string): Promise<string[]> {
  const { data: biz } = await client
    .from("businesses")
    .select("name, sub_category, phone, address, description")
    .eq("id", businessId)
    .maybeSingle();
  if (!biz) return ["İşletme kaydı"];
  const required: Array<[unknown, string]> = [
    [biz.name, "İşletme adı"],
    [biz.sub_category, "Alt kategori"],
    [biz.phone, "Telefon"],
    [biz.address, "Adres"],
    [biz.description, "Kısa açıklama"],
  ];
  return required.filter(([v]) => String(v ?? "").trim().length < 2).map(([, label]) => label);
}

/** FAZ 1 — ÇİFT KAYIT (aynı başlık + çakışan tarih aralığı) araması.
 *  Yalnızca kendi işletmesinin kampanyaları arasında aranır (RLS + business_id). */
const normCampaignTitle = (s: string) => s.replace(/\s+/g, " ").trim().toLocaleLowerCase("tr-TR");

async function findDuplicateCampaign(
  client: Awaited<ReturnType<typeof sb>>,
  businessId: string,
  title: string,
  startsAt: Date,
  endsAt: Date | null,
): Promise<Row | null> {
  const { data } = await client
    .from("campaigns")
    .select("id, code, title, starts_at, ends_at, status")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(200);
  const wanted = normCampaignTitle(title);
  if (!wanted) return null;
  const aStart = startsAt.getTime();
  const aEnd = endsAt && !Number.isNaN(endsAt.getTime()) ? endsAt.getTime() : Infinity;
  for (const r of (data ?? []) as Row[]) {
    if (String(r.status ?? "") === "ENDED") continue; // süresi dolanlar engel oluşturmaz
    if (normCampaignTitle(String(r.title ?? "")) !== wanted) continue;
    const bStart = new Date(String(r.starts_at ?? "")).getTime();
    const bEnd = r.ends_at ? new Date(String(r.ends_at)).getTime() : Infinity;
    if (Number.isNaN(bStart)) continue;
    // tarih aralıkları kesişiyor mu (bitişsiz = açık uçlu)
    if (aStart <= bEnd && bStart <= aEnd) return r;
  }
  return null;
}

export async function campaignUpsert(actor: BusinessActorLite, body: Row) {
  const client = await sb();
  const action = String(body.action ?? "create");

  if (action === "status") {
    const id = String(body.id ?? "");
    const status = String(body.status ?? "");
    if (!["DRAFT", "PUBLISHED", "PAUSED", "ENDED"].includes(status)) throw new ActionError(400, "Geçersiz durum.");
    const { data: row } = await client.from("campaigns").select("*").eq("id", id).maybeSingle();
    if (!row) throw new ActionError(404, "Kampanya bulunamadı.");
    if (str(row.business_id) !== actor.businessId) throw new ActionError(403, "Bu kampanya size ait değil.");
    if (status === "PUBLISHED") {
      // İSTEK (d): görsel olmadan yayınlama YOK.
      if (!String(row.image_url ?? "").trim())
        throw new ActionError(422, "Görsel olmadan kampanya yayınlanamaz. Kampanyayı düzenleyip kampanya görseli ekle.");
      // İSTEK (a): eksiksiz profil olmadan yayınlama YOK.
      const missing = await requireCompleteProfile(client, actor.businessId);
      if (missing.length)
        throw new ActionError(422, `İşletme profili eksiksiz. Eksik zorunlu alanlar: ${missing.join(", ")}. İşletme Profili bölümünü tamamlayın.`);
    }
    const { data: updated, error } = await client
      .from("campaigns")
      .update({ status })
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) fail(error);
    await logAudit(actor.email, actor.staffRole, `CAMPAIGN_${status}`, "campaigns", id, { title: row.title });
    return Response.json({ ok: true, campaign: cam(updated as Row) });
  }

  // FAZ 1 — DOĞRULAMA TEK KAYNAKTAN: manuel form, AI taslağı ve bu kayıt servisi
  // lib/campaignRules.ts içindeki validateCampaignPayload'ı paylaşır (aynı mesajlar).
  const id = body.id ? String(body.id) : null;
  let existing: Row | null = null;
  if (id) {
    const { data: ex } = await client.from("campaigns").select("*").eq("id", id).maybeSingle();
    if (!ex) throw new ActionError(404, "Kampanya bulunamadı.");
    if (str(ex.business_id) !== actor.businessId) throw new ActionError(403, "Bu kampanya size ait değil.");
    existing = ex as Row;
  }

  const errors = validateCampaignPayload(body, {
    existingImageUrl: existing ? String(existing.image_url ?? "") : null,
  });
  if (Object.keys(errors).length) return Response.json({ ok: false, errors }, { status: 422 });

  // Normalize/klasörleme — doğrulamadan geçmiş veriyle çalışır (eskisiyle aynı).
  const title = String(body.title ?? "").trim();
  const type = String(body.type ?? "PERCENT");
  const discountPercent = clamp(body.discountPercent, 0, 70);
  const discountAmountCents = clamp(body.discountAmountCents, 0, 5_000_000);
  const description = String(body.description ?? "").trim();
  const terms = String(body.terms ?? "").trim();

  const startsAt = body.startsAt ? new Date(String(body.startsAt)) : new Date();
  const endsAt = body.endsAt ? new Date(String(body.endsAt)) : null;

  const minBasketCents = clamp(body.minBasketCents, 0, 10_000_000);
  const currency = ["TRY", "USD", "GEL", "EUR"].includes(String(body.currency)) ? String(body.currency) : "TRY";
  // FAZ 12C-3 — kapsam ÇOKLU: gel-al / rezerve / paket servis ayrı ayrı
  // işaretlenebilir (biri, ikisi, üçü ya da hepsi) + ÖDEME kapsamı (nakit/kart).
  // Kart maliyeti daha yüksek olduğu için örn. "yalnız nakit" kampanya tanımlanır.
  const ORDER_MODES = ["GEL_AL", "REZERVE", "PAKET_SERVIS"];
  const rawModes = Array.isArray(body.serviceModes) && body.serviceModes.length
    ? body.serviceModes.map(String) // FAZ 12C-3 — yeni çoklu seçim
    : [String(body.serviceMode ?? "")]; // eski tekli alanla geriye uyum
  const serviceModes = [...new Set(rawModes.flatMap((v) => (v === "ALL" ? ORDER_MODES : ORDER_MODES.includes(v) ? [v] : [])))];
  const paymentScope = [...new Set(
    (Array.isArray(body.paymentScope) && body.paymentScope.length ? body.paymentScope.map(String) : ["CASH_DOOR", "CARD_DOOR"])
      .filter((v: string) => v === "CASH_DOOR" || v === "CARD_DOOR"),
  )];
  // Eski tekli kolon geriye uyumluluk için: üçü → ALL, tek → o, karma → ALL
  // (yeni tüm okuyucular service_modes / payment_scope alanlarını kullanır).
  const legacyServiceMode = serviceModes.length === 3 || serviceModes.length === 2 ? "ALL" : serviceModes[0];

  const values: Row = {
    title,
    description,
    terms,
    type,
    discount_percent: discountPercent,
    discount_amount_cents: discountAmountCents,
    min_basket_cents: minBasketCents,
    max_discount_cents: clamp(body.maxDiscountCents, 0, 5_000_000),
    currency,
    service_mode: legacyServiceMode,
    service_modes: serviceModes,
    payment_scope: paymentScope,
    starts_at: startsAt.toISOString(),
    ends_at: endsAt ? endsAt.toISOString() : null,
    time_start: body.timeStart ? String(body.timeStart) : null,
    time_end: body.timeEnd ? String(body.timeEnd) : null,
    days: Array.isArray(body.days) ? body.days.map((d: unknown) => clamp(d, 0, 6)).slice(0, 7) : [],
    per_customer_limit: clamp(body.perCustomerLimit, 1, 100, 1),
    usage_limit: body.usageLimit ? clamp(body.usageLimit, 1, 1_000_000) : null,
    eligible_items: Array.isArray(body.eligibleItems) ? body.eligibleItems.map(String).slice(0, 20) : [],
    exclusions: Array.isArray(body.exclusions) ? body.exclusions.map(String).slice(0, 20) : [],
    image_url: body.imageUrl ? String(body.imageUrl).slice(0, 400) : null,
    qr_enabled: body.qrEnabled !== false,
    status: body.publish === true ? "PUBLISHED" : "DRAFT",
    moderation_status: "PENDING",
    is_sponsored: false,
  };

  // Öneri motorundan gelen yeni kampanya işaretlenir (sonuç ölçümü için).
  if (!id && typeof body.sourceSuggestion === "string" && /^[a-z]{2,20}$/.test(body.sourceSuggestion))
    (values as Row).source_suggestion = body.sourceSuggestion;

  // (id / existing daha doğrulamanın hemen başında çözüldü — FAZ 1 sıralaması.)

  // İSTEK (d): görsel olmadan yayınlama YOK (istekte yeni görsel yoksa mevcut görsel korunur).
  const effectiveImage =
    values.image_url ?? (existing ? String(existing.image_url ?? "").slice(0, 400) : null);
  values.image_url = effectiveImage;
  const publishWanted = body.publish === true;
  if (publishWanted && !effectiveImage)
    throw new ActionError(422, "Görsel olmadan kampanya yayınlanamaz. Kampanya görseli yükleyip (bağlantı girip) tekrar yayınla.");
  // İSTEK (a): eksiksiz işletme profili olmadan kampanya OLUŞTURMA ve YAYINLAMA YOK.
  if (publishWanted || !id) {
    const missing = await requireCompleteProfile(client, actor.businessId);
    if (missing.length)
      throw new ActionError(422, `İşletme profili eksiksiz. Eksik zorunlu alanlar: ${missing.join(", ")}. İşletme Profili bölümünü tamamlayın.`);
  }

  if (id && existing) {
    const { data: updated, error } = await client
      .from("campaigns")
      // Koşullar değiştiyse moderasyon yeniden gerekir.
      .update(values)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) fail(error);
    await logAudit(actor.email, actor.staffRole, "CAMPAIGN_UPDATED", "campaigns", id, { title });
    return Response.json({ ok: true, campaign: cam(updated as Row) });
  }

  // FAZ 1 — ÇİFT KAYIT ENGELİ: aynı başlık + çakışan tarih aralığı zaten varsa
  // yeni satır açılmaz (çift tıklama / iki kez gönderim / AI tekrarı). id'li
  // düzenlemeler bundan muaftır; ENDED (süresi dolan) kayıtlar sayılmaz.
  if (!id) {
    const dup = await findDuplicateCampaign(client, actor.businessId, title, startsAt, endsAt);
    if (dup)
      throw new ActionError(
        409,
        `Bu başlık ve tarih aralığında kampanya zaten var (${String(dup.code)}). Yeni kayıt açmak yerine mevcut kampanyayı düzenleyin ya da başlığı/tarihleri değiştirin.`,
      );
  }

  const code = `DMP-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  const { data: created, error } = await client
    .from("campaigns")
    .insert({ ...values, business_id: actor.businessId, code, slug: `${slugify(title)}-${code.toLowerCase()}` })
    .select("*")
    .maybeSingle();
  if (error || !created) fail(error);

  const { error: qrError } = await client.from("qr_codes").insert({
    code: `QR-${code}`,
    business_id: actor.businessId,
    campaign_id: (created as Row).id,
    customer_id: null,
    status: "ACTIVE",
  });
  if (qrError) fail(qrError);

  await trackEvent("qr_generated", { businessId: actor.businessId, campaignId: str((created as Row).id), meta: { code } });
  await logAudit(actor.email, actor.staffRole, "CAMPAIGN_CREATED", "campaigns", str((created as Row).id), { title, code });
  return Response.json({ ok: true, campaign: cam(created as Row) });
}

export async function campaignBump(id: string, field: string) {
  const client = await sb();
  const { error } = await client.rpc("dv_campaign_bump", { p_campaign_id: id, p_field: field });
  if (error) fail(error);
  return Response.json({ ok: true });
}

/* ================================================================== *
 * İŞLETME (/api/business)
 * ================================================================== */

const EDITABLE = [
  "name",
  "description",
  "story",
  "phone",
  "whatsapp",
  "instagram",
  "website",
  "address",
  "subCategory",
  "logoText",
  "coverImage",
] as const;

const toSnake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

export async function businessAction(actor: BusinessActorLite, body: Row) {
  const client = await sb();
  const action = String(body.action ?? "profile");

  if (action === "profile") {
    // İSTEK (a): işletme sahibi profilini EKSİKSİZ doldurmalı — zorunlu alanlar.
    const profileErrors: Record<string, string> = {};
    const requiredProfile: Array<[string, string]> = [
      ["name", "İşletme adı"],
      ["subCategory", "Alt kategori"],
      ["phone", "Telefon"],
      ["address", "Adres"],
      ["description", "Kısa açıklama"],
    ];
    for (const [key, label] of requiredProfile) {
      if (String(body[key] ?? "").trim().length < 2) profileErrors[key] = `${label} zorunludur.`;
    }
    if (Object.keys(profileErrors).length)
      return Response.json({ ok: false, errors: profileErrors }, { status: 422 });
    const patch: Row = {};
    for (const key of EDITABLE) if (typeof body[key] === "string") patch[toSnake(key)] = String(body[key]).slice(0, 1500);
    if (!Object.keys(patch).length) throw new ActionError(400, "Güncellenecek alan yok.");
    // RLS: işletme personeli yalnızca kendi işletmesini günceller (çapraz işletme imkânsız).
    const { data: row, error } = await client
      .from("businesses")
      .update(patch)
      .eq("id", actor.businessId)
      .select("*")
      .maybeSingle();
    if (error) fail(error);
    if (!row) throw new ActionError(404, "İşletme bulunamadı.");
    // Konum: kayıtlı adresten otomatik çekilir (geocode); olmazsa tarayıcı konumu (açıksa) kullanılır.
    let location: "address" | "browser" | "kept" | "none" = "kept";
    let saved = row as Row;
    const r0 = row as Row;
    const hasCoord = validCoord(Number(r0.lat), Number(r0.lng));
    if (typeof body.address === "string" && (body.address !== body.prevAddress || !hasCoord || body.relocate === true)) {
      const g = await geocodeAddress(String(r0.address ?? ""), { district: r0.district as string, city: r0.city as string, country: r0.country as string });
      const bl = Number(body.browserLat), bg = Number(body.browserLng);
      const pick = g ?? (validCoord(bl, bg) ? { lat: bl, lng: bg } : null);
      if (pick) {
        const { data: r2 } = await client.from("businesses").update({ lat: pick.lat, lng: pick.lng }).eq("id", actor.businessId).select("*").maybeSingle();
        if (r2) saved = r2 as Row;
        location = g ? "address" : "browser";
      } else location = "none";
    }
    await logAudit(actor.email, actor.staffRole, "BUSINESS_PROFILE_UPDATED", "businesses", actor.businessId, {
      fields: Object.keys(patch), location,
    });
    return Response.json({ ok: true, business: cam(saved), location });
  }

  if (action === "hours") {
    // İSTEK: işletme paneli → profil → ÇALIŞMA SAATLERİ düzenlenebilir olmalı.
    // Kaydı OLAN gün güncellenir, satırı OLMAYAN gün insert edilir (FAZ 10 ile
    // yeni açılan işletmelerde business_hours tohumu yoktur). Yetki rotada
    // (profile.write) + RLS'te: yalnızca kendi işletmesinin satırları yazılır.
    const rows = Array.isArray(body.hours) ? body.hours : [];
    if (!rows.length) throw new ActionError(400, "Güncellenecek gün bulunamadı.");
    const timeOk = (v: unknown) => (/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(String(v ?? "")) ? String(v) : null);

    const { data: existing, error: exErr } = await client
      .from("business_hours")
      .select("id, day_of_week")
      .eq("business_id", actor.businessId);
    if (exErr) fail(exErr);
    const idByDay = new Map<number, string>();
    for (const r of (existing ?? []) as Row[]) idByDay.set(Number(r.day_of_week), String(r.id ?? ""));

    let updated = 0;
    let inserted = 0;
    for (const h of rows.slice(0, 7)) {
      const r = h as Row;
      const day = Number(r.dayOfWeek);
      if (!Number.isInteger(day) || day < 0 || day > 6) continue;
      const payload = {
        opens_at: timeOk(r.opensAt) ?? "09:00",
        closes_at: timeOk(r.closesAt) ?? "22:00",
        closed: r.closed === true,
      };
      const id = String(r.id ?? "") || (idByDay.get(day) ?? "");
      if (id) {
        const { error } = await client
          .from("business_hours")
          .update(payload)
          .eq("id", id)
          .eq("business_id", actor.businessId);
        if (error) fail(error);
        updated += 1;
      } else {
        const { error } = await client
          .from("business_hours")
          .insert({ ...payload, business_id: actor.businessId, day_of_week: day });
        if (error) fail(error);
        idByDay.set(day, "");
        inserted += 1;
      }
    }
    if (!updated && !inserted) throw new ActionError(400, "Geçerli gün bulunamadı (dayOfWeek 0-6).");
    await logAudit(actor.email, actor.staffRole, "BUSINESS_HOURS_UPDATED", "businesses", actor.businessId, {
      updated,
      inserted,
    });
    return Response.json({ ok: true, updated, inserted });
  }

  /* Site içi reklam: AI "AD" içeriği yayınlanınca ad_campaigns (ACTIVE) kaydı oluşur/güncellenir; abonelik pakete dahildir (ek ücret yok). */
  const syncAd = async (row: Row, live: boolean) => {
    if (str(row.kind).toUpperCase() !== "AD") return;
    const cid = str(row.id);
    const { data: ex } = await client.from("ad_campaigns").select("id").eq("content_id", cid).maybeSingle();
    if (!live) {
      if (ex) await client.from("ad_campaigns").update({ status: "ENDED" }).eq("id", str(ex.id));
      return;
    }
    const { data: biz } = await client.from("businesses").select("city, district, category").eq("id", actor.businessId).maybeSingle();
    const fields = {
      name: str(row.title).slice(0, 140) || "Reklam",
      headline: str(row.title).slice(0, 140),
      ad_body: str(row.body).slice(0, 1500),
      cta: nulStr(row.cta),
      status: "ACTIVE",
      ends_at: null,
    };
    if (ex) await client.from("ad_campaigns").update(fields).eq("id", str(ex.id));
    else
      await client.from("ad_campaigns").insert({
        business_id: actor.businessId, content_id: cid, source: "AI_CONTENT", placement: "ANASAYFA",
        city: str(biz?.city) || "İstanbul", district: nulStr(biz?.district), category: nulStr(biz?.category),
        budget_cents: 0, starts_at: new Date().toISOString(), ...fields,
      });
  };

  if (action === "content_decision") {
    const decision = String(body.decision ?? "");
    const status = decision === "publish" ? "PUBLISHED" : decision === "reject" ? "REJECTED" : "APPROVED";
    const { data: row } = await client.from("ai_contents").select("*").eq("id", String(body.id ?? "")).maybeSingle();
    if (!row) throw new ActionError(404, "İçerik bulunamadı.");
    if (str(row.business_id) !== actor.businessId) throw new ActionError(403, "Bu içerik size ait değil.");
    const { data: updated, error } = await client
      .from("ai_contents")
      .update({ status, approved_at: status === "REJECTED" ? null : new Date().toISOString() })
      .eq("id", str(row.id))
      .select("*")
      .maybeSingle();
    if (error) fail(error);
    await syncAd(row as Row, status === "PUBLISHED");
    await logAudit(actor.email, actor.staffRole, `AI_CONTENT_${status}`, "ai_contents", str(row.id), {});
    return Response.json({ ok: true, content: cam(updated as Row) });
  }

  if (action === "content_update") {
    const id = String(body.id ?? "");
    const { data: row } = await client.from("ai_contents").select("*").eq("id", id).maybeSingle();
    if (!row || str(row.business_id) !== actor.businessId) throw new ActionError(404, "İçerik bulunamadı.");
    const title = String(body.title ?? "").trim().slice(0, 140);
    const text = String(body.body ?? "").trim().slice(0, 1500);
    if (title.length < 3 || text.length < 3) throw new ActionError(422, "Başlık ve metin boş olamaz.");
    const cta = String(body.cta ?? "").trim().slice(0, 80) || null;
    const { data: updated, error } = await client.from("ai_contents").update({ title, body: text, cta }).eq("id", id).select("*").maybeSingle();
    if (error) fail(error);
    // Yayındaki reklamsa metin canlıda da güncellenir.
    if (str(row.status) === "PUBLISHED") await syncAd(updated as Row, true);
    await logAudit(actor.email, actor.staffRole, "AI_CONTENT_EDITED", "ai_contents", id, {});
    return Response.json({ ok: true, content: cam(updated as Row) });
  }

  if (action === "content_delete") {
    const id = String(body.id ?? "");
    const { data: row } = await client.from("ai_contents").select("*").eq("id", id).maybeSingle();
    if (!row || str(row.business_id) !== actor.businessId) throw new ActionError(404, "İçerik bulunamadı.");
    await client.from("ad_campaigns").delete().eq("content_id", id);
    await client.from("ai_contents").delete().eq("id", id);
    await logAudit(actor.email, actor.staffRole, "AI_CONTENT_DELETED", "ai_contents", id, {});
    return Response.json({ ok: true });
  }

  if (action === "plan_day_toggle") {
    const id = String(body.id ?? "");
    const { data: row } = await client
      .from("marketing_plan_days")
      .update({ done: body.done === true })
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (!row) throw new ActionError(404, "Görev bulunamadı.");
    await logAudit(actor.email, actor.staffRole, "PLAN_DAY_TOGGLED", "marketing_plan_days", id, { done: row.done });
    return Response.json({ ok: true, day: cam(row as Row) });
  }

  if (action === "video_request") {
    const { data: row, error } = await client
      .from("ai_contents")
      .insert({
        business_id: actor.businessId,
        kind: "VIDEO_EDIT_REQUEST",
        platform: "DampingVar Video Hizmeti",
        title: `Video düzenleme talebi — ${String(body.fileName ?? "belirtilmedi").slice(0, 120)}`,
        body: `${String(body.note ?? "").slice(0, 600)}\n\nDurum: üretim servisi bağlı değil. Talep, hizmet bedeli kurallarına göre fiyatlandırılıp faturalandırılır.`,
        cta: "Talebi değerlendir",
        status: "DRAFT",
        meta: { fileName: String(body.fileName ?? ""), renderStatus: "NOT_RENDERED", integration: "NOT_CONNECTED" },
      })
      .select("*")
      .maybeSingle();
    if (error || !row) fail(error);
    await logAudit(actor.email, actor.staffRole, "VIDEO_SERVICE_REQUESTED", "ai_contents", str(row.id), {});
    return Response.json({ ok: true, content: cam(row as Row) });
  }

  if (action === "video_upload") {
    // FAZ 11 — Dosya tarayıcıdan DOĞRUDAN Storage'a yüklendi (Vercel gövde
    // limiti nedeniyle sunucu üzerinden geçirilemez). Burada yalnızca yol +
    // kayıt doğrulanır: yol bu işletmenin klasöründe başlamalı, kayıt
    // video_assets tablosuna işletme-üyesi INSERT ile düşer (RLS sınırı).
    const storagePath = String(body.storagePath ?? "");
    const prefix = `${actor.businessId}/`;
    if (!storagePath.startsWith(prefix) || storagePath.length > 300 || storagePath.includes("..")) {
      throw new ActionError(400, "Geçersiz dosya yolu.");
    }
    const title = String(body.title ?? "Yüklenen video").slice(0, 120);
    const { data: row, error } = await client
      .from("video_assets")
      .insert({
        business_id: actor.businessId,
        kind: "UPLOADED_EDIT",
        topic: "UPLOADED_EDIT",
        title,
        storage_path: storagePath,
        status: "DRAFT",
        created_by: actor.email,
      })
      .select("*")
      .maybeSingle();
    if (error || !row) fail(error);
    // Hizmet talebi kaydı — mevcut video_request akışıyla tutarlı (best-effort;
    // ana kayıt video_assets olduğu için ikincil hata kullanıcıyı kilitlemesin).
    await client.from("ai_contents").insert({
      business_id: actor.businessId,
      kind: "VIDEO_EDIT_REQUEST",
      platform: "DampingVar Video Hizmeti",
      title: `Video düzenleme talebi — ${title}`,
      body: "Yüklenen dosya güvenli biçimde Storage'a kaydedildi. Kesim, altyazı ve marka uyumu düzenlemesi ücretli hizmet olarak sunulur.",
      cta: "Talebi değerlendir",
      status: "DRAFT",
      meta: { storagePath, integration: "STORAGE_CONNECTED", renderStatus: "NOT_RENDERED" },
    });
    await logAudit(actor.email, actor.staffRole, "VIDEO_UPLOADED", "video_assets", str(row.id), { storagePath });
    return Response.json({ ok: true, video: cam(row as Row) });
  }

  /* ---------- FAZ 12D — işletme medyası: kapak / galeri / storyboard sahnesi ---------- */

  if (action === "cover") {
    // Kapak/banner: dosya business-media'ya (public) yüklenir; burada yol+URL
    // doğrulanır ve businesses.cover_image yazılır (public sayfa bandı okur).
    const storagePath = String(body.storagePath ?? "");
    const url = String(body.url ?? "");
    if (url) {
      if (
        !storagePath.startsWith(`${actor.businessId}/`) ||
        storagePath.length > 300 ||
        storagePath.includes("..") ||
        !url.includes(`/object/public/business-media/${storagePath}`)
      )
        throw new ActionError(400, "Geçersiz görsel yolu.");
    }
    const { data: row, error } = await client
      .from("businesses")
      .update({ cover_image: url ? url.slice(0, 600) : null })
      .eq("id", actor.businessId)
      .select("id")
      .maybeSingle();
    if (error) fail(error);
    if (!row) throw new ActionError(404, "İşletme bulunamadı.");
    await logAudit(actor.email, actor.staffRole, "BUSINESS_COVER_SET", "businesses", actor.businessId, { url: Boolean(url) });
    return Response.json({ ok: true, coverImage: url || null });
  }

  if (action === "media_add") {
    // "İşletmeden kareler" galerisi: public bucket → public URL → business_media.
    const storagePath = String(body.storagePath ?? "");
    const url = String(body.url ?? "");
    if (
      !storagePath.startsWith(`${actor.businessId}/`) ||
      storagePath.length > 300 ||
      storagePath.includes("..") ||
      !url.includes(`/object/public/business-media/${storagePath}`)
    )
      throw new ActionError(400, "Geçersiz görsel yolu.");
    const caption = String(body.caption ?? "").trim().slice(0, 120);
    // Yumuşak sınır: işletme başına 24 kare (istismarı ve maliyet patlamasını önler).
    const { count } = await client
      .from("business_media")
      .select("id", { count: "exact", head: true })
      .eq("business_id", actor.businessId);
    if ((count ?? 0) >= 24) throw new ActionError(400, "Galeri sınırına ulaşıldı (en fazla 24 kare).");
    const { data: row, error } = await client
      .from("business_media")
      .insert({ business_id: actor.businessId, kind: "IMAGE", url: url.slice(0, 600), caption: caption || null, sort_order: count ?? 0 })
      .select("*")
      .maybeSingle();
    if (error || !row) fail(error);
    await logAudit(actor.email, actor.staffRole, "MEDIA_ADDED", "business_media", str(row.id), { storagePath });
    return Response.json({ ok: true, media: cam(row as Row) });
  }

  if (action === "media_delete") {
    const mediaId = String(body.id ?? "");
    if (!MEDIA_UUID_RE.test(mediaId)) throw new ActionError(400, "Geçersiz kimlik.");
    const { data: row } = await client
      .from("business_media")
      .select("id, url")
      .eq("id", mediaId)
      .eq("business_id", actor.businessId)
      .maybeSingle();
    if (!row) throw new ActionError(404, "Galeri görseli bulunamadı.");
    const { error } = await client.from("business_media").delete().eq("id", str(row.id));
    if (error) fail(error);
    // En iyi çaba: storage dosyası da kaldırılsın (başarısızsa kayıt zaten düşmüştür).
    const path = mediaPathOf(String(row.url ?? ""));
    if (path) await client.storage.from("business-media").remove([path]).catch(() => undefined);
    await logAudit(actor.email, actor.staffRole, "MEDIA_DELETED", "business_media", str(row.id), {});
    return Response.json({ ok: true });
  }

  if (action === "scene_image") {
    // Storyboard sahne görseli: video_assets.scenes[i].image (public bucket URL).
    const videoId = String(body.videoId ?? "");
    const index = Number(body.index ?? -1);
    if (!Number.isInteger(index) || index < 0 || index > 99) throw new ActionError(400, "Geçersiz sahne.");
    const image = typeof body.image === "string" && body.image ? body.image.slice(0, 600) : null;
    if (image && !image.includes("/object/public/business-media/")) throw new ActionError(400, "Geçersiz görsel adresi.");
    // Sahiplik: RLS member UPDATE (migration 0003) kendi işini korur; açık kontrol de.
    const { data: own } = await client.from("video_assets").select("id, business_id").eq("id", videoId).maybeSingle();
    if (!own || str(own.business_id) !== actor.businessId) throw new ActionError(404, "Video bulunamadı.");
    await setSceneImage(client, videoId, index, image);
    await logAudit(actor.email, actor.staffRole, "SCENE_IMAGE_SET", "video_assets", videoId, { index, image: Boolean(image) });
    return Response.json({ ok: true });
  }

  /* FAZ 12A — Sesli/web sipariş durum güncellemesi (MANAGER/OWNER). */
  if (action === "order_status") {
    const id = String(body.id ?? "");
    const status = String(body.status ?? "");
    if (!["CONFIRMED", "REJECTED", "PREPARING", "READY", "COMPLETED", "CANCELLED"].includes(status))
      throw new ActionError(400, "Geçersiz sipariş durumu.");
    const { data: row } = await client.from("orders").select("id, business_id, status").eq("id", id).maybeSingle();
    if (!row) throw new ActionError(404, "Sipariş bulunamadı.");
    if (str(row.business_id) !== actor.businessId) throw new ActionError(403, "Bu sipariş size ait değil.");
    const { data: updated, error } = await client.from("orders").update({ status }).eq("id", id).select("*").maybeSingle();
    if (error) fail(error);
    await logAudit(actor.email, actor.staffRole, "ORDER_STATUS_CHANGED", "orders", id, { from: str(row.status), to: status });
    return Response.json({ ok: true, order: cam(updated as Row) });
  }

  /* FAZ 12C — Sipariş ayarları (MANAGER/OWNER): modlar (gel-al/rezerve/paket
   * servis; varsayılan kapalı — işletme isterse açar), "sipariş alıyorum"
   * anahtarı, otomatik fiş yazdırma, işletme KDV oranı (0/1/10/18/20). */
  if (action === "growth_profile_save") {
    const money = (v: unknown, max: number) => {
      if (v === null || v === undefined || String(v).trim() === "") return null;
      const x = Number(String(v).replace(",", "."));
      if (!Number.isFinite(x) || x < 0 || x > max) throw new ActionError(422, "Sayısal alanlar geçersiz.");
      return Math.round(x * 100);
    };
    const marginRaw = body.marginPct;
    const margin = marginRaw === null || marginRaw === undefined || String(marginRaw).trim() === "" ? null : Number(String(marginRaw).replace(",", "."));
    if (margin !== null && (!Number.isFinite(margin) || margin < 0 || margin > 100)) throw new ActionError(422, "Kâr marjı 0-100 arasında olmalı.");
    // Rakipler: konum adresten otomatik çözülür (yalnızca yeni/değişen adresler; Nominatim hız sınırı için en çok 4).
    const { data: prevGp } = await client.from("business_growth_profiles").select("competitors").eq("business_id", actor.businessId).maybeSingle();
    const prevComps = sanitizeCompetitors(prevGp?.competitors);
    const competitors = sanitizeCompetitors(body.competitors);
    let geocoded = 0;
    for (const c of competitors) {
      const prev = prevComps.find((x) => x.name.toLowerCase() === c.name.toLowerCase());
      if (!c.address) { c.lat = null; c.lng = null; continue; }
      if (prev && prev.address === c.address && prev.lat != null) { c.lat = prev.lat; c.lng = prev.lng; continue; }
      if (geocoded >= 4) { c.lat = null; c.lng = null; continue; }
      geocoded += 1;
      const g = await geocodeAddress(c.address, { country: null });
      c.lat = g?.lat ?? null; c.lng = g?.lng ?? null;
    }
    const ALLOWED = ["TRENDYOL_GO", "YEMEKSEPETI", "GETIR", "MIGROS_YEMEK", "KENDI_KURYESI", "DIGER"];
    const platforms = (Array.isArray(body.platforms) ? body.platforms : []).map(String).filter((p) => ALLOWED.includes(p));
    const row = {
      business_id: actor.businessId,
      monthly_revenue_cents: money(body.monthlyRevenue, 1_000_000_000),
      avg_basket_cents: money(body.avgBasket, 10_000_000),
      margin_pct: margin,
      busy_hours: nulStr(String(body.busyHours ?? "").trim().slice(0, 120)),
      quiet_hours: nulStr(String(body.quietHours ?? "").trim().slice(0, 120)),
      competitors,
      platforms,
      platform_discount_note: nulStr(String(body.platformDiscountNote ?? "").trim().slice(0, 300)),
      goal: nulStr(String(body.goal ?? "").trim().slice(0, 200)),
      updated_at: new Date().toISOString(),
    };
    const { error } = await client.from("business_growth_profiles").upsert(row, { onConflict: "business_id" });
    if (error) fail(error);
    await logAudit(actor.email, actor.staffRole, "GROWTH_PROFILE_SAVED", "business_growth_profiles", actor.businessId, {});
    return Response.json({ ok: true });
  }

  if (action === "growth_suggest") {
    const [{ data: biz }, { data: gp }] = await Promise.all([
      client.from("businesses").select("id, name, district, category, lat, lng").eq("id", actor.businessId).maybeSingle(),
      client.from("business_growth_profiles").select("*").eq("business_id", actor.businessId).maybeSingle(),
    ]);
    if (!biz) throw new ActionError(404, "İşletme bulunamadı.");
    const radiusKm = 3;
    const hasLocation = validCoord(Number(biz.lat), Number(biz.lng));
    let nearby = 0, active = 0, withWindow = 0;
    const discounts: number[] = [];
    if (hasLocation) {
      const { data: peers } = await client.from("businesses").select("id, lat, lng").eq("category", str(biz.category)).neq("id", actor.businessId).is("suspended_at", null).limit(400);
      const near = ((peers ?? []) as Row[]).filter((b) => validCoord(Number(b.lat), Number(b.lng)) &&
        haversineKm({ lat: Number(biz.lat), lng: Number(biz.lng) }, { lat: Number(b.lat), lng: Number(b.lng) }) <= radiusKm);
      nearby = near.length;
      if (near.length) {
        const { data: camps } = await client.from("campaigns").select("discount_percent, time_start, status, moderation_status, business_id")
          .in("business_id", near.map((b) => str(b.id))).eq("status", "PUBLISHED").eq("moderation_status", "APPROVED");
        for (const c of (camps ?? []) as Row[]) {
          active += 1;
          if (Number(c.discount_percent) > 0) discounts.push(Number(c.discount_percent));
          if (c.time_start) withWindow += 1;
        }
      }
    }
    const profile: GrowthProfileIn | null = gp ? {
      monthlyRevenueCents: gp.monthly_revenue_cents == null ? null : Number(gp.monthly_revenue_cents),
      avgBasketCents: gp.avg_basket_cents == null ? null : Number(gp.avg_basket_cents),
      marginPct: gp.margin_pct == null ? null : Number(gp.margin_pct),
      busyHours: nulStr(gp.busy_hours), quietHours: nulStr(gp.quiet_hours),
      competitors: sanitizeCompetitors(gp.competitors),
      platforms: ((gp.platforms ?? []) as string[]).map(String),
      platformDiscountNote: nulStr(gp.platform_discount_note), goal: nulStr(gp.goal),
    } : null;
    // Faz 3: öneriden oluşturulan kampanyaların toplam sonucu.
    const history: SuggestionHistory = {};
    {
      const { data: mine } = await client.from("campaigns").select("source_suggestion, views, clicks, redemptions").eq("business_id", actor.businessId).not("source_suggestion", "is", null);
      for (const c of (mine ?? []) as Row[]) {
        const k = str(c.source_suggestion);
        const h = (history[k] ??= { campaigns: 0, views: 0, clicks: 0, redemptions: 0 });
        h.campaigns += 1; h.views += Number(c.views) || 0; h.clicks += Number(c.clicks) || 0; h.redemptions += Number(c.redemptions) || 0;
      }
    }
    const result = buildSuggestions({
      history,
      businessName: str(biz.name), district: str(biz.district), profile,
      market: {
        hasLocation, radiusKm, nearbyBusinesses: nearby, activeCampaigns: active, withTimeWindow: withWindow,
        avgDiscountPercent: discounts.length ? discounts.reduce((a, b) => a + b, 0) / discounts.length : null,
        maxDiscountPercent: discounts.length ? Math.max(...discounts) : null,
      },
    });
    const marketIn = {
      hasLocation, radiusKm, nearbyBusinesses: nearby, activeCampaigns: active, withTimeWindow: withWindow,
      avgDiscountPercent: discounts.length ? discounts.reduce((a, b) => a + b, 0) / discounts.length : null,
      maxDiscountPercent: discounts.length ? Math.max(...discounts) : null,
    };
    const resilience = profile ? computeResilience({ profile, business: { lat: hasLocation ? Number(biz.lat) : null, lng: hasLocation ? Number(biz.lng) : null }, market: marketIn }) : null;
    const unlocated = profile ? profile.competitors.filter((c) => c.address && c.lat == null).map((c) => c.name) : [];
    if (unlocated.length) result.warnings.push(`Şu rakiplerin konumu çözülemedi: ${unlocated.join(", ")}. Adresi mahalle, sokak ve ilçe ile tam yaz; aynı kayıtta en çok 4 yeni adres çözülür.`);
    return Response.json({ ok: true, ...result, resilience });
  }

  if (action === "growth_polish_ad") {
    const title = String(body.title ?? "").trim().slice(0, 140);
    const text = String(body.body ?? "").trim().slice(0, 600);
    if (title.length < 3 || text.length < 3) throw new ActionError(422, "Uyarlanacak metin boş.");
    const { data: cfgs, error: cfgErr } = await client.rpc("dv_llm_active");
    if (cfgErr) fail(cfgErr);
    const order = ["claude", "gemini", "openai", "openrouter"];
    const cfg = ((cfgs ?? []) as Row[]).sort((a, b) => order.indexOf(str(a.provider)) - order.indexOf(str(b.provider)))[0];
    if (!cfg || !isProvider(cfg.provider)) throw new ActionError(409, "Aktif bir AI sağlayıcısı yok. Yönetici AI ayarlarından bir sağlayıcıyı aktif etmeli.");
    const { data: biz } = await client.from("businesses").select("name, district, category, description").eq("id", actor.businessId).maybeSingle();
    const prompt = [
      "Sen bir yerel işletme reklam metin yazarısın. Aşağıdaki reklam taslağını işletmenin diline uyarla.",
      `İşletme: ${str(biz?.name)} (${str(biz?.category)}, ${str(biz?.district)}). Tanım: ${str(biz?.description).slice(0, 300)}`,
      "KURALLAR: Türkçe yaz. Sayıları, indirim oranlarını, saatleri ve koşulları AYNEN koru. Satış/artış garantisi, 'en iyi', 'tek' gibi doğrulanamaz iddialar ekleme. Başlık en çok 70 karakter, metin en çok 280 karakter, CTA en çok 30 karakter.",
      'Yalnızca şu JSON\'u döndür: {"title":"...","body":"...","cta":"..."}',
      `Taslak başlık: ${title}`, `Taslak metin: ${text}`, `Taslak CTA: ${str(body.cta)}`,
    ].join("\n");
    try {
      const raw = await generate(cfg.provider, decryptKey(str(cfg.api_key_enc)), str(cfg.model), prompt, 1200);
      const m = /\{[\s\S]*\}/.exec(raw);
      const j = m ? (JSON.parse(m[0]) as Row) : null;
      const t2 = String(j?.title ?? "").trim().slice(0, 140), b2 = String(j?.body ?? "").trim().slice(0, 600);
      if (!t2 || !b2) throw new Error("Yanıt çözümlenemedi.");
      // Güvenlik: orijinaldeki sayılar korunmalı (indirim/saat değişmesin).
      const nums = (x: string) => (x.match(/\d+/g) ?? []).sort().join(",");
      if (nums(title + " " + text) !== nums(t2 + " " + b2)) throw new Error("Yanıt sayıları/oranları değiştirdi; reddedildi.");
      await logAudit(actor.email, actor.staffRole, "GROWTH_AD_POLISHED", "businesses", actor.businessId, { provider: cfg.provider });
      return Response.json({ ok: true, provider: cfg.provider, ad: { title: t2, body: b2, cta: String(j?.cta ?? "").trim().slice(0, 80) || str(body.cta) } });
    } catch (e) {
      throw new ActionError(502, `AI uyarlaması başarısız: ${e instanceof Error ? e.message : "bilinmeyen hata"}`);
    }
  }

  if (action === "growth_save_ad") {
    const title = String(body.title ?? "").trim().slice(0, 140);
    const text = String(body.body ?? "").trim().slice(0, 1500);
    if (title.length < 3 || text.length < 3) throw new ActionError(422, "Reklam metni boş olamaz.");
    const { error } = await client.from("ai_contents").insert({
      business_id: actor.businessId, kind: "AD", platform: "DampingVar Reklam Ağı", title, body: text,
      cta: nulStr(String(body.cta ?? "").trim().slice(0, 80)), variant: "M", status: "DRAFT", created_by: "ENGINE",
    });
    if (error) fail(error);
    await logAudit(actor.email, actor.staffRole, "GROWTH_AD_DRAFT_SAVED", "ai_contents", actor.businessId, {});
    return Response.json({ ok: true });
  }

  if (action === "plan_request") {
    if (actor.staffRole !== "OWNER" && actor.staffRole !== "MANAGER") throw new ActionError(403, "Paket talebi için işletme sahibi veya yönetici olmalısın.");
    const plan = String(body.planCode ?? "");
    const { data, error } = await client.rpc("dv_plan_request", { p_plan: plan, p_note: typeof body.note === "string" ? body.note : null });
    if (error) fail(error);
    await logAudit(actor.email, actor.staffRole, "PLAN_REQUESTED", "businesses", actor.businessId, { plan });
    return Response.json({ ok: true, request: data });
  }

  if (action === "settings_save") {
    const { data: cur } = await client
      .from("businesses")
      .select("mode_gel_al, mode_paket_servis, mode_rezerve, accepting_orders, order_autoprint, kdv_rate, kdv_rate_source")
      .eq("id", actor.businessId)
      .maybeSingle();
    if (!cur) throw new ActionError(404, "İşletme bulunamadı.");
    const b2 = (v: unknown, dflt: boolean) => (typeof v === "boolean" ? v : dflt);
    // FAZ 13 — işletme KDV oranı: 0..100 aralığı (mevzuat oranları sabit liste değildir).
    // Oran değiştirilirse kaynak 'manual' olur, doğrulama zamanı yazılır; sonraki importlarda EZİLMEZ.
    const curRate = cur.kdv_rate == null ? null : Number(cur.kdv_rate);
    let nextRate: number | null = curRate;
    let kdvChanged = false;
    const rawRate = body.kdvRate;
    if (rawRate !== undefined && rawRate !== null && String(rawRate).trim() !== "") {
      const nRate = Number(String(rawRate).replace(",", "."));
      if (!isValidKdvRate(nRate)) throw new ActionError(422, "KDV oranı 0 ile 100 arasında olmalı (en fazla 2 ondalık).");
      nextRate = roundRate(nRate);
      kdvChanged = curRate == null || Math.abs(curRate - nextRate) > 1e-9;
    }
    const payload: Row = {
      mode_gel_al: b2(body.modeGelAl, cur.mode_gel_al === true),
      mode_paket_servis: b2(body.modePaketServis, cur.mode_paket_servis === true),
      mode_rezerve: b2(body.modeRezerve, cur.mode_rezerve === true),
      accepting_orders: b2(body.acceptingOrders, cur.accepting_orders !== false),
      order_autoprint: b2(body.orderAutoprint, cur.order_autoprint !== false),
      kdv_rate: nextRate,
    };
    if (kdvChanged) {
      payload.kdv_rate_source = "manual";
      payload.kdv_verified_at = new Date().toISOString();
      payload.kdv_needs_review = false;
    }
    if ("deliveryRadiusKm" in body) {
      const raw = body.deliveryRadiusKm;
      if (raw === null || raw === "" ) payload.delivery_radius_km = null;
      else {
        const km = Number(String(raw).replace(",", "."));
        if (!Number.isFinite(km) || km <= 0 || km > 200) throw new ActionError(400, "Teslimat yarıçapı 0,5 ile 200 km arasında olmalı (boş = sınırsız).");
        payload.delivery_radius_km = Math.round(km * 10) / 10;
      }
    }
    const { data: updated, error } = await client.from("businesses").update(payload).eq("id", actor.businessId).select("*").maybeSingle();
    if (error) fail(error);
    await logAudit(actor.email, actor.staffRole, "BUSINESS_ORDER_SETTINGS", "businesses", actor.businessId, payload);
    if (kdvChanged) {
      await logAudit(actor.email, actor.staffRole, "KDV_RATE_CHANGED", "businesses", actor.businessId, {
        from: curRate, to: nextRate, source: "manual", previousSource: cur.kdv_rate_source ?? null,
      });
    }
    return Response.json({ ok: true, settings: cam(updated as Row) });
  }

  /* Sipariş bakiyesi ekleme (yalnız OWNER). Adet, paketin minimum adedi ve katları olmalıdır;
   * tutar = adet × paket birim fiyatı (hizmet bedeli; faturalanacak satır olarak deftere yazılır).
   * Doğrulama ve bakiye artışı veritabanı RPC'sinde atomik yapılır; adet burada da ön-kontrol edilir. */
  if (action === "order_topup") {
    const qty = Math.trunc(Number(body.qty));
    if (!Number.isFinite(qty) || qty < 1) throw new ActionError(400, "Geçerli bir adet girin.");
    const { data, error } = await client.rpc("dv_topup_order_credits", { p_business_id: actor.businessId, p_qty: qty });
    if (error) fail(error);
    const r = (data ?? {}) as Row;
    await logAudit(actor.email, actor.staffRole, "ORDER_CREDIT_TOPUP", "businesses", actor.businessId, {
      qty, amountCents: r.amountCents, unitPriceCents: r.unitPriceCents,
    });
    return Response.json({ ok: true, topup: r });
  }

  /* FAZ 12B — Ürün CRUD (MANAGER/OWNER). İki fiyat: işletme içi (gel-al/rezervasyon)
   * = price_cents, adrese teslim (paket servis) = delivery_price_cents (boşsa aynı fiyat). */
  if (action === "product_save") {
    const id = body.id ? String(body.id) : null;
    const name = String(body.name ?? "").trim().slice(0, 120);
    const description = body.description ? String(body.description).trim().slice(0, 300) : null;
    const category = body.category ? String(body.category).trim().slice(0, 60) : null;
    const imageUrl = body.imageUrl ? String(body.imageUrl).trim().slice(0, 400) : null;
    const priceCents = Math.round(clamp(body.priceCents, 0, 10_000_000));
    const deliveryPriceCents =
      body.deliveryPriceCents === null || body.deliveryPriceCents === undefined || String(body.deliveryPriceCents) === ""
        ? null
        : Math.round(clamp(body.deliveryPriceCents, 0, 10_000_000));
    const active = body.active !== false;
    // FAZ 12C — ürün notları/ekstraları (ör. Turşu, Biber, Ketçap) + ürün bazlı KDV.
    const options = Array.isArray(body.options)
      ? (body.options as unknown[]).map((o) => String(o ?? "").trim().slice(0, 40)).filter(Boolean).slice(0, 20)
      : [];
    // FAZ 13 — ürün bazlı KDV (null → işletme varsayılanı devralınır) + KDV dahil/hariç.
    const kdvEmpty = body.kdvRate === null || body.kdvRate === undefined || String(body.kdvRate).trim() === "";
    const kdvNum = kdvEmpty ? null : Number(String(body.kdvRate).replace(",", "."));
    if (!kdvEmpty && !isValidKdvRate(kdvNum)) throw new ActionError(422, "Ürün KDV oranı 0 ile 100 arasında olmalı (en fazla 2 ondalık).");
    const kdvRate = kdvNum == null ? null : roundRate(kdvNum);
    const kdvIncluded = body.kdvIncluded === true;
    if (name.length < 2) throw new ActionError(422, "Ürün adı en az 2 karakter olmalı.");
    // FAZ 4 (onaylı): fiyat BOŞ GEÇİLEMEZ — AI taslakları fiyatı bilerek doldurmaz,
    // onay sırasında kullanıcı girer. 0 da girilmelidir (ücretsiz ürün tanımlanamaz).
    if (!Number.isFinite(Number(body.priceCents)) || Number(body.priceCents) <= 0)
      throw new ActionError(422, "Ürün fiyatı girilmelidir (0 olamaz); onay sırasında fiyatı doldurun.");
    const payload: Row = {
      name,
      description,
      category,
      image_url: imageUrl,
      price_cents: priceCents,
      delivery_price_cents: deliveryPriceCents,
      options,
      kdv_rate: kdvRate,
      kdv_included: kdvIncluded,
      active,
    };
    if (id) {
      const { data: ex } = await client.from("products").select("id, business_id").eq("id", id).maybeSingle();
      if (!ex) throw new ActionError(404, "Ürün bulunamadı.");
      if (str(ex.business_id) !== actor.businessId) throw new ActionError(403, "Bu ürün size ait değil.");
      const { data: updated, error } = await client.from("products").update(payload).eq("id", id).select("*").maybeSingle();
      if (error) fail(error);
      await logAudit(actor.email, actor.staffRole, "PRODUCT_UPDATED", "products", id, { name, deliveryPriceCents, kdvRate, kdvIncluded });
      return Response.json({ ok: true, product: cam(updated as Row) });
    }
    const { data: created, error } = await client
      .from("products")
      .insert({ ...payload, business_id: actor.businessId })
      .select("*")
      .maybeSingle();
    if (error || !created) fail(error);
    await logAudit(actor.email, actor.staffRole, "PRODUCT_CREATED", "products", String((created as Row).id), { name, kdvRate, kdvIncluded });
    return Response.json({ ok: true, product: cam(created as Row) });
  }
  if (action === "product_delete") {
    const id = String(body.id ?? "");
    const { data: ex } = await client.from("products").select("id, business_id, name").eq("id", id).maybeSingle();
    if (!ex) throw new ActionError(404, "Ürün bulunamadı.");
    if (str(ex.business_id) !== actor.businessId) throw new ActionError(403, "Bu ürün size ait değil.");
    const { error } = await client.from("products").delete().eq("id", id);
    if (error) fail(error);
    await logAudit(actor.email, actor.staffRole, "PRODUCT_DELETED", "products", id, { name: str(ex.name) });
    return Response.json({ ok: true });
  }

  if (action === "ad_request") {
    // Site içi reklam abonelik paketine dahildir: bütçe isteğe bağlıdır (boş = 0, ekstra ücret yok).
    const { data: row, error } = await client
      .from("ad_campaigns")
      .insert({
        business_id: actor.businessId,
        name: String(body.name ?? "Yeni reklam kampanyası").slice(0, 140),
        placement: String(body.placement ?? "KATEGORI"),
        city: String(body.city ?? "İstanbul"),
        district: String(body.district ?? "").slice(0, 80) || null,
        category: String(body.category ?? "").slice(0, 80) || null,
        budget_cents: Math.max(0, Math.min(100_000_000, Math.round(Number(body.budgetCents ?? 0) || 0))),
        // AI Büyüme Asistanı brief'i (isteğe bağlı; migration 0010 ile eklenen alan).
        brief: body.brief ? String(body.brief).slice(0, 2000) : null,
        // Reklam, yönetici onayı olmadan yayına girmez.
        status: "PENDING_APPROVAL",
        starts_at: body.startsAt ? new Date(String(body.startsAt)).toISOString() : new Date().toISOString(),
        ends_at: body.endsAt ? new Date(String(body.endsAt)).toISOString() : null,
      })
      .select("*")
      .maybeSingle();
    if (error || !row) fail(error);
    await logAudit(actor.email, actor.staffRole, "AD_REQUESTED", "ad_campaigns", str(row.id), {
      placement: row.placement,
      budgetCents: row.budget_cents,
    });
    return Response.json({ ok: true, ad: cam(row as Row) });
  }

  throw new ActionError(400, "Bilinmeyen işlem.");
}

/** store-media nesnesini en iyi çabayla siler (kayıt zaten güncellendi; dosya artığı kullanıcıyı kilitlemesin). */
async function removeStoreObject(client: Awaited<ReturnType<typeof sb>>, path: string | null) {
  if (!path) return;
  await client.storage.from(STORE_BUCKET).remove([path]).catch(() => undefined);
}

/* ================================================================== *
 * ADMİN (/api/admin) — RLS: yalnızca is_admin() satırlara dokunabilir
 * ================================================================== */

const nulStr = (v: unknown): string | null => (v == null || v === "" ? null : String(v));
const clampInt = (v: unknown, min: number, max: number) => Math.max(min, Math.min(max, Math.round(Number(v ?? 0)) || 0));

export async function adminAction(user: SessionUserLite, body: Row) {
  const client = await sb();
  const action = String(body.action ?? "");
  const id = String(body.id ?? "");

  switch (action) {
    case "approve_business": {
      // FAZ 10 — "İşletme Aç" talebi onayı: businesses + business_staff yazılır,
      // rol customer→business, talep approved (dv_admin_approve_business).
      const userId = String(body.user_id ?? "");
      if (!userId) throw new ActionError(400, "Kullanıcı gerekli.");
      const { data, error } = await client.rpc("dv_admin_approve_business", { p_user_id: userId });
      if (error) fail(error);
      await logAudit(user.email, "ADMIN", "BUSINESS_SIGNUP_APPROVED", "profiles", userId, data as Row);
      return Response.json({ ok: true, business: data });
    }
    case "revoke_business": {
      // FAZ 10 — onay geri alma: işletme askıya alınır (suspended_at),
      // personel bağlantıları kapanır, rol customer'a döner (dv_admin_revoke_business).
      const userId = String(body.user_id ?? "");
      if (!userId) throw new ActionError(400, "Kullanıcı gerekli.");
      const { data, error } = await client.rpc("dv_admin_revoke_business", { p_user_id: userId });
      if (error) fail(error);
      await logAudit(user.email, "ADMIN", "BUSINESS_SIGNUP_REVOKED", "profiles", userId, data as Row);
      return Response.json({ ok: true, revoke: data });
    }
    case "campaign_moderate": {
      const decision = String(body.decision ?? "");
      if (!["APPROVED", "REJECTED", "PENDING"].includes(decision)) throw new ActionError(400, "Geçersiz karar.");
      const { data: row, error } = await client
        .from("campaigns")
        .update({ moderation_status: decision })
        .eq("id", id)
        .select("*")
        .maybeSingle();
      if (error) fail(error);
      if (!row) throw new ActionError(404, "Kampanya bulunamadı.");
      await logAudit(user.email, "ADMIN", `CAMPAIGN_${decision}`, "campaigns", id, { title: row.title });
      return Response.json({ ok: true, campaign: cam(row as Row) });
    }
    case "campaign_feature": {
      const { data: row, error } = await client
        .from("campaigns")
        .update({ is_sponsored: body.isSponsored === true })
        .eq("id", id)
        .select("*")
        .maybeSingle();
      if (error) fail(error);
      if (!row) throw new ActionError(404, "Kampanya bulunamadı.");
      await logAudit(user.email, "ADMIN", "CAMPAIGN_SPONSOR_TOGGLE", "campaigns", id, { isSponsored: row.is_sponsored });
      return Response.json({ ok: true, campaign: cam(row as Row) });
    }
    case "business_verify": {
      const patch: Row = { verified: body.verified === true };
      if (body.featured === true) patch.featured = true;
      const { data: row, error } = await client.from("businesses").update(patch).eq("id", id).select("*").maybeSingle();
      if (error) fail(error);
      if (!row) throw new ActionError(403, "İşletme güncellenemedi (yetki/RLS). 20261118000002_plan_requests.sql migration'ını çalıştırdığından emin ol.");
      await logAudit(user.email, "ADMIN", "BUSINESS_VERIFY", "businesses", id, { verified: row.verified });
      return Response.json({ ok: true, business: cam(row as Row) });
    }

    /* ---------- FAZ 12D — admin medya yönetimi (kapak / galeri / video / sahne) ---------- */

    case "business_cover": {
      // Admin herhangi bir işletmenin kapak/banner görselini yükleyebilir/kaldırabilir.
      if (!MEDIA_UUID_RE.test(id)) throw new ActionError(400, "İşletme gerekli.");
      const storagePath = String(body.storagePath ?? "");
      const url = String(body.url ?? "");
      if (url) {
        if (
          !storagePath.startsWith(`${id}/`) ||
          storagePath.length > 300 ||
          storagePath.includes("..") ||
          !url.includes(`/object/public/business-media/${storagePath}`)
        )
          throw new ActionError(400, "Geçersiz görsel yolu.");
      }
      const { data: row, error } = await client
        .from("businesses")
        .update({ cover_image: url ? url.slice(0, 600) : null })
        .eq("id", id)
        .select("id")
        .maybeSingle();
      if (error) fail(error);
      if (!row) throw new ActionError(404, "İşletme bulunamadı.");
      await logAudit(user.email, "ADMIN", "BUSINESS_COVER_SET", "businesses", id, { url: Boolean(url) });
      return Response.json({ ok: true });
    }

    case "business_media_add": {
      const businessId = String(body.business_id ?? "");
      if (!MEDIA_UUID_RE.test(businessId)) throw new ActionError(400, "İşletme gerekli.");
      const storagePath = String(body.storagePath ?? "");
      const url = String(body.url ?? "");
      if (
        !storagePath.startsWith(`${businessId}/`) ||
        storagePath.length > 300 ||
        storagePath.includes("..") ||
        !url.includes(`/object/public/business-media/${storagePath}`)
      )
        throw new ActionError(400, "Geçersiz görsel yolu.");
      const caption = String(body.caption ?? "").trim().slice(0, 120);
      const { count } = await client
        .from("business_media")
        .select("id", { count: "exact", head: true })
        .eq("business_id", businessId);
      if ((count ?? 0) >= 24) throw new ActionError(400, "Galeri sınırına ulaşıldı (en fazla 24 kare).");
      const { data: row, error } = await client
        .from("business_media")
        .insert({ business_id: businessId, kind: "IMAGE", url: url.slice(0, 600), caption: caption || null, sort_order: count ?? 0 })
        .select("*")
        .maybeSingle();
      if (error || !row) fail(error);
      await logAudit(user.email, "ADMIN", "MEDIA_ADDED", "business_media", str(row.id), { businessId, storagePath });
      return Response.json({ ok: true, media: cam(row as Row) });
    }

    case "business_media_delete": {
      const mediaId = String(body.id ?? "");
      if (!MEDIA_UUID_RE.test(mediaId)) throw new ActionError(400, "Geçersiz kimlik.");
      const { data: row } = await client.from("business_media").select("id, url").eq("id", mediaId).maybeSingle();
      if (!row) throw new ActionError(404, "Galeri görseli bulunamadı.");
      const { error } = await client.from("business_media").delete().eq("id", str(row.id));
      if (error) fail(error);
      const path = mediaPathOf(String(row.url ?? ""));
      if (path) await client.storage.from("business-media").remove([path]).catch(() => undefined);
      await logAudit(user.email, "ADMIN", "MEDIA_DELETED", "business_media", str(row.id), {});
      return Response.json({ ok: true });
    }

    case "video_upload_admin": {
      // Admin, seçtiği işletmenin video kütüphanesine video yükler
      // (storage yolu o işletmenin klasöründe; business-video private bucket).
      const businessId = String(body.business_id ?? "");
      if (!MEDIA_UUID_RE.test(businessId)) throw new ActionError(400, "İşletme gerekli.");
      const storagePath = String(body.storagePath ?? "");
      if (!storagePath.startsWith(`${businessId}/`) || storagePath.length > 300 || storagePath.includes(".."))
        throw new ActionError(400, "Geçersiz dosya yolu.");
      const title = String(body.title ?? "Yüklenen video").slice(0, 120);
      const { data: row, error } = await client
        .from("video_assets")
        .insert({
          business_id: businessId,
          kind: "UPLOADED_EDIT",
          topic: "UPLOADED_EDIT",
          title,
          storage_path: storagePath,
          status: "DRAFT",
          created_by: user.email,
        })
        .select("*")
        .maybeSingle();
      if (error || !row) fail(error);
      await logAudit(user.email, "ADMIN", "VIDEO_UPLOADED", "video_assets", str(row.id), { businessId, storagePath });
      return Response.json({ ok: true, video: cam(row as Row) });
    }

    case "scene_image": {
      const videoId = String(body.videoId ?? "");
      const index = Number(body.index ?? -1);
      if (!Number.isInteger(index) || index < 0 || index > 99) throw new ActionError(400, "Geçersiz sahne.");
      const image = typeof body.image === "string" && body.image ? body.image.slice(0, 600) : null;
      if (image && !image.includes("/object/public/business-media/")) throw new ActionError(400, "Geçersiz görsel adresi.");
      await setSceneImage(client, videoId, index, image);
      await logAudit(user.email, "ADMIN", "SCENE_IMAGE_SET", "video_assets", videoId, { index, image: Boolean(image) });
      return Response.json({ ok: true });
    }

    /* ---------- Site medyası (store-media: image/ · video/) ---------- */

    case "site_media_set": {
      // Tarayıcı dosyayı store-media'ya yükledi (admin RLS); burada slot kaydı yazılır (yükle/değiştir).
      const slotKey = String(body.slotKey ?? "");
      const slot = SLOT_BY_KEY[slotKey];
      if (!slot) throw new ActionError(400, "Geçersiz medya alanı.");
      const storagePath = String(body.storagePath ?? "");
      const url = String(body.url ?? "");
      if (!validStorePath(slot.kind, storagePath) || !urlMatchesStorePath(url, storagePath))
        throw new ActionError(400, "Geçersiz dosya yolu.");
      const { data: old } = await client.from("site_media").select("storage_path").eq("slot_key", slotKey).maybeSingle();
      const { error } = await client.from("site_media").upsert({
        slot_key: slotKey,
        kind: slot.kind,
        storage_path: storagePath,
        url,
        alt: String(body.alt ?? "").trim().slice(0, 160) || null,
        mime_type: String(body.mimeType ?? "").slice(0, 80) || null,
        size_bytes: Number.isFinite(Number(body.sizeBytes)) ? Math.max(0, Math.trunc(Number(body.sizeBytes))) : null,
        updated_at: new Date().toISOString(),
        updated_by: user.email,
      });
      if (error) fail(error);
      const oldPath = old ? str(old.storage_path) : "";
      if (oldPath && oldPath !== storagePath) await removeStoreObject(client, oldPath);
      await logAudit(user.email, "ADMIN", old ? "SITE_MEDIA_REPLACED" : "SITE_MEDIA_SET", "site_media", slotKey, { storagePath });
      return Response.json({ ok: true });
    }

    case "site_media_clear": {
      const slotKey = String(body.slotKey ?? "");
      if (!SLOT_BY_KEY[slotKey]) throw new ActionError(400, "Geçersiz medya alanı.");
      const { data: old } = await client.from("site_media").select("storage_path").eq("slot_key", slotKey).maybeSingle();
      if (!old) throw new ActionError(404, "Bu alanda yüklü dosya yok.");
      const { error } = await client.from("site_media").delete().eq("slot_key", slotKey);
      if (error) fail(error);
      await removeStoreObject(client, str(old.storage_path));
      await logAudit(user.email, "ADMIN", "SITE_MEDIA_DELETED", "site_media", slotKey, {});
      return Response.json({ ok: true });
    }

    case "storyboard_media_set": {
      // Storyboard kaydına izlenebilir video (kind=video) veya kapak görseli (kind=poster) ekler/değiştirir.
      const videoId = String(body.videoId ?? "");
      if (!MEDIA_UUID_RE.test(videoId)) throw new ActionError(400, "Geçersiz video kimliği.");
      const which = body.kind === "poster" ? "poster" : "video";
      const storagePath = String(body.storagePath ?? "");
      const url = String(body.url ?? "");
      if (!validStorePath(which === "poster" ? "image" : "video", storagePath) || !urlMatchesStorePath(url, storagePath))
        throw new ActionError(400, "Geçersiz dosya yolu.");
      const { data: old } = await client.from("video_assets").select("id, poster, video_url, video_path").eq("id", videoId).maybeSingle();
      if (!old) throw new ActionError(404, "Video kaydı bulunamadı.");
      const patch: Row =
        which === "poster"
          ? { poster: url, poster_path: storagePath }
          : { video_url: url, video_path: storagePath, render_status: "RENDERED" };
      const { error } = await client.from("video_assets").update(patch).eq("id", videoId);
      if (error) fail(error);
      const prev = which === "poster" ? storePathOfUrl(nulStr(old.poster)) : str(old.video_path) || storePathOfUrl(nulStr(old.video_url));
      if (prev && prev !== storagePath) await removeStoreObject(client, prev);
      await logAudit(user.email, "ADMIN", which === "poster" ? "STORYBOARD_POSTER_SET" : "STORYBOARD_VIDEO_SET", "video_assets", videoId, { storagePath });
      return Response.json({ ok: true });
    }

    case "storyboard_media_clear": {
      const videoId = String(body.videoId ?? "");
      if (!MEDIA_UUID_RE.test(videoId)) throw new ActionError(400, "Geçersiz video kimliği.");
      const which = body.kind === "poster" ? "poster" : "video";
      const { data: old } = await client.from("video_assets").select("id, poster, video_url, video_path").eq("id", videoId).maybeSingle();
      if (!old) throw new ActionError(404, "Video kaydı bulunamadı.");
      const prev = which === "poster" ? storePathOfUrl(nulStr(old.poster)) : str(old.video_path) || storePathOfUrl(nulStr(old.video_url));
      const patch: Row =
        which === "poster"
          ? { poster: null, poster_path: null }
          : { video_url: null, video_path: null, render_status: "NOT_RENDERED" };
      const { error } = await client.from("video_assets").update(patch).eq("id", videoId);
      if (error) fail(error);
      await removeStoreObject(client, prev);
      await logAudit(user.email, "ADMIN", which === "poster" ? "STORYBOARD_POSTER_CLEARED" : "STORYBOARD_VIDEO_CLEARED", "video_assets", videoId, {});
      return Response.json({ ok: true });
    }
    case "business_plan": {
      const planCode = String(body.planCode ?? "");
      const { data: pkg } = await client.from("packages").select("*").eq("code", planCode).limit(1);
      if (!pkg?.length) throw new ActionError(400, "Geçersiz paket kodu.");
      const { data: row, error } = await client
        .from("businesses")
        .update({ plan_code: planCode })
        .eq("id", id)
        .select("*")
        .maybeSingle();
      if (error) fail(error);
      if (!row) throw new ActionError(403, "Paket güncellenemedi (yetki/RLS). 20261118000002_plan_requests.sql migration'ını çalıştırdığından emin ol.");
      await logAudit(user.email, "ADMIN", "BUSINESS_PLAN_CHANGED", "businesses", id, { planCode });
      return Response.json({ ok: true, business: cam(row as Row) });
    }
    case "plan_request_decide": {
      const { data, error } = await client.rpc("dv_plan_request_decide", { p_id: id, p_approve: body.approve === true });
      if (error) fail(error);
      await logAudit(user.email, "ADMIN", body.approve === true ? "PLAN_REQUEST_APPROVED" : "PLAN_REQUEST_REJECTED", "plan_requests", id, data as Row);
      return Response.json({ ok: true, result: data });
    }
    case "llm_save": {
      const provider = body.provider;
      if (!isProvider(provider)) throw new ActionError(400, "Geçersiz sağlayıcı.");
      const patch: Row = { updated_at: new Date().toISOString(), updated_by: user.email };
      if (typeof body.enabled === "boolean") patch.enabled = body.enabled;
      if (typeof body.model === "string") patch.model = body.model.trim().slice(0, 120) || LLM_PROVIDERS.find((p) => p.id === provider)?.defaultModel;
      const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
      if (apiKey) {
        if (apiKey.length < 12 || apiKey.length > 400 || /\s/.test(apiKey)) throw new ActionError(422, "API anahtarı geçersiz görünüyor.");
        if (!llmSecretConfigured()) throw new ActionError(500, "Sunucuda LLM_KEY_SECRET ortam değişkeni tanımlı değil (en az 16 karakter). Önce onu ekleyip siteyi yeniden dağıtın; anahtar şifrelenemeden kaydedilmez.");
        patch.api_key_enc = encryptKey(apiKey);
        patch.key_last4 = apiKey.slice(-4);
      }
      if (patch.enabled === true && !apiKey) {
        const { data: cur } = await client.from("llm_providers").select("api_key_enc").eq("provider", provider).maybeSingle();
        if (!cur?.api_key_enc) throw new ActionError(422, "Aktif etmek için önce API anahtarı gir.");
      }
      const { error } = await client.from("llm_providers").upsert({ provider, ...patch }, { onConflict: "provider" });
      if (error) fail(error);
      // Anahtar log'a yazılmaz.
      await logAudit(user.email, "ADMIN", "LLM_PROVIDER_SAVED", "llm_providers", String(provider), { enabled: patch.enabled ?? null, keyChanged: Boolean(apiKey), model: patch.model ?? null });
      return Response.json({ ok: true });
    }
    case "llm_test": {
      const provider = body.provider;
      if (!isProvider(provider)) throw new ActionError(400, "Geçersiz sağlayıcı.");
      const { data: cur } = await client.from("llm_providers").select("api_key_enc, model").eq("provider", provider).maybeSingle();
      if (!cur?.api_key_enc) throw new ActionError(422, "Önce API anahtarını kaydet.");
      try {
        const key = decryptKey(String(cur.api_key_enc));
        const out = await generate(provider, key, String(cur.model || LLM_PROVIDERS.find((p) => p.id === provider)?.defaultModel), "Yalnızca 'tamam' yaz.", 256);
        return Response.json({ ok: true, reply: out.slice(0, 60) });
      } catch (e) {
        throw new ActionError(502, `Bağlantı başarısız: ${e instanceof Error ? e.message : "bilinmeyen hata"}`);
      }
    }
    case "package_update": {
      const code = String(body.code ?? id);
      const { data: row, error } = await client
        .from("packages")
        .update({
          price_monthly_cents: clampInt(body.priceMonthlyCents, 0, 100_000_000),
          ai_quota_monthly: clampInt(body.aiQuotaMonthly, 0, 100_000),
          // Sipariş kotası: boş/null = tanımsız (sınırlama yok). Birim fiyat boşsa bakiye eklenemez.
          order_quota_monthly: nullableInt(body.orderQuotaMonthly, 0, 10_000_000),
          order_unit_price_cents: nullableInt(body.orderUnitPriceCents, 0, 100_000_000),
          order_topup_min_qty: Math.max(1, clampInt(body.orderTopupMinQty ?? 1, 1, 1_000_000)),
          active: body.active === undefined ? true : body.active === true,
        })
        .eq("code", code)
        .select("*")
        .maybeSingle();
      if (error) fail(error);
      if (!row) throw new ActionError(404, "Paket bulunamadı.");
      await logAudit(user.email, "ADMIN", "PACKAGE_UPDATED", "packages", row.id, { code });
      return Response.json({ ok: true, package: cam(row as Row) });
    }
    case "fee_rule_update": {
      const { data: row, error } = await client
        .from("service_fee_rules")
        .update({
          amount_cents: clampInt(body.amountCents, 0, 100_000_000),
          rate: Math.max(0, Math.min(1, Number(body.rate ?? 0) || 0)),
          active: body.active === undefined ? true : body.active === true,
          // Yeni kural ileriye dönük geçerli olur; geçmiş faturalar değişmez.
          valid_from: new Date().toISOString(),
        })
        .eq("id", id)
        .select("*")
        .maybeSingle();
      if (error) fail(error);
      if (!row) throw new ActionError(404, "Kural bulunamadı.");
      await logAudit(user.email, "ADMIN", "FEE_RULE_UPDATED", "service_fee_rules", id, {});
      return Response.json({ ok: true, rule: cam(row as Row) });
    }
    /* ---------------- Faturalama / cari hesap (yalnız ADMIN; RPC'ler ayrıca is_admin() doğrular) ---------------- */
    case "billing_preview": {
      const { data, error } = await client.rpc("dv_billing_preview", {
        p_business_id: String(body.businessId ?? ""), p_period: String(body.period ?? ""),
      });
      if (error) fail(error);
      return Response.json({ ok: true, preview: data });
    }
    case "billing_invoice_create": {
      const rate = Number(body.taxRatePct) / 100;
      if (!Number.isFinite(rate)) throw new ActionError(400, "KDV oranı gerekli.");
      const extra = Array.isArray(body.extra) ? body.extra : [];
      const { data, error } = await client.rpc("dv_billing_create_invoice", {
        p_business_id: String(body.businessId ?? ""),
        p_period: String(body.period ?? ""),
        p_number: String(body.number ?? ""),
        p_invoice_date: String(body.invoiceDate ?? ""),
        p_tax_rate: rate,
        p_note: body.note ? String(body.note) : null,
        p_extra: extra,
        p_allow_additional: body.allowAdditional === true,
      });
      if (error) fail(error);
      const r = (data ?? {}) as Row;
      await logAudit(user.email, "ADMIN", "INVOICE_CREATED", "invoices", String(r.invoiceId ?? ""), {
        number: r.number, totalCents: r.totalCents, period: body.period,
      });
      return Response.json({ ok: true, invoice: r });
    }
    case "billing_set_status": {
      const status = String(body.status ?? "");
      const { data, error } = await client.rpc("dv_billing_set_status", {
        p_invoice_id: id, p_status: status,
        p_date: body.date ? String(body.date) : null,
        p_method: body.method ? String(body.method) : null,
        p_note: body.note ? String(body.note) : null,
      });
      if (error) fail(error);
      await logAudit(user.email, "ADMIN", `INVOICE_${status}`, "invoices", id, {});
      return Response.json({ ok: true, result: data });
    }
    case "billing_balances": {
      const { data, error } = await client.rpc("dv_billing_balances", { p_as_of: body.asOf ? String(body.asOf) : null });
      if (error) fail(error);
      return Response.json({ ok: true, balances: data ?? [] });
    }
    case "billing_statement": {
      const businessId = String(body.businessId ?? "");
      if (!businessId) throw new ActionError(400, "İşletme seçin.");
      const from = body.from ? String(body.from) : null;
      const to = body.to ? String(body.to) : null;
      const { data: rows, error } = await client
        .from("billing_entries").select("*").eq("business_id", businessId)
        .order("entry_date", { ascending: true }).order("created_at", { ascending: true });
      if (error) fail(error);
      const all = (rows ?? []) as Row[];
      const mapE = (r: Row) => ({
        id: String(r.id), entryDate: String(r.entry_date), createdAt: String(r.created_at ?? ""), kind: String(r.kind),
        description: String(r.description ?? ""), debitCents: Number(r.debit_cents ?? 0), creditCents: Number(r.credit_cents ?? 0),
        invoiceId: r.invoice_id ? String(r.invoice_id) : null,
      });
      const entries = all.map(mapE);
      const opening = from ? entries.filter((e) => e.entryDate < from).reduce((x, e) => x + e.debitCents - e.creditCents, 0) : 0;
      const inRange = entries.filter((e) => (!from || e.entryDate >= from) && (!to || e.entryDate <= to));
      return Response.json({ ok: true, openingCents: opening, entries: inRange });
    }
    case "invoice_status": {
      /* Eski uç: yalnızca cari hesaba yazan yeni akışa yönlendirilir (durum elle değiştirilemez). */
      const status = String(body.status ?? "");
      if (!["PAID", "CANCELLED", "REFUNDED"].includes(status))
        throw new ActionError(400, "Fatura durumu yalnızca ödeme geldi / iptal / iade olarak değiştirilebilir.");
      const { error } = await client.rpc("dv_billing_set_status", {
        p_invoice_id: id, p_status: status, p_date: null, p_method: null, p_note: null,
      });
      if (error) fail(error);
      await logAudit(user.email, "ADMIN", `INVOICE_${status}`, "invoices", id, {});
      return Response.json({ ok: true });
    }
    case "bonus_policy_update": {
      const { data: row, error } = await client
        .from("bonus_policies")
        .update({
          reward_kind: body.rewardKind === "PERCENT_OF_BASKET" ? "PERCENT_OF_BASKET" : "FIXED",
          reward_cents: clampInt(body.rewardCents, 0, 1_000_000),
          reward_percent: Math.max(0, Math.min(0.5, Number(body.rewardPercent ?? 0) || 0)),
          max_reward_cents: clampInt(body.maxRewardCents, 0, 1_000_000),
          min_purchase_cents: clampInt(body.minPurchaseCents, 0, 10_000_000),
          valid_days: clampInt(body.validDays, 1, 365),
          max_per_inviter: clampInt(body.maxPerInviter, 0, 1000),
          requires_verification: body.requiresVerification !== false,
          active: body.active === undefined ? true : body.active === true,
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .select("*")
        .maybeSingle();
      if (error) fail(error);
      if (!row) throw new ActionError(404, "Politika bulunamadı.");
      await logAudit(user.email, "ADMIN", "BONUS_POLICY_UPDATED", "bonus_policies", id, {});
      return Response.json({ ok: true, policy: cam(row as Row) });
    }
    case "fraud_resolve": {
      const status = body.status === "CLEARED" ? "CLEARED" : "BLOCKED";
      const { data: row, error } = await client.from("fraud_reviews").update({ status }).eq("id", id).select("*").maybeSingle();
      if (error) fail(error);
      if (!row) throw new ActionError(404, "Kayıt bulunamadı.");
      await logAudit(user.email, "ADMIN", `FRAUD_${status}`, "fraud_reviews", id, {});
      return Response.json({ ok: true, fraud: cam(row as Row) });
    }
    case "ad_status": {
      const status = String(body.status ?? "");
      if (!["DRAFT", "PENDING_APPROVAL", "ACTIVE", "ENDED"].includes(status))
        throw new ActionError(400, "Geçersiz reklam durumu.");
      const { data: row, error } = await client.from("ad_campaigns").update({ status }).eq("id", id).select("*").maybeSingle();
      if (error) fail(error);
      if (!row) throw new ActionError(404, "Reklam bulunamadı.");
      await logAudit(user.email, "ADMIN", `AD_${status}`, "ad_campaigns", id, { name: row.name });
      return Response.json({ ok: true, ad: cam(row as Row) });
    }
    case "ai_setting": {
      const key = String(body.key ?? "");
      const value = String(body.value ?? "").slice(0, 400);
      if (!key) throw new ActionError(400, "Anahtar gerekli.");
      const { data: row, error } = await client.from("ai_settings").update({ value }).eq("key", key).select("*").maybeSingle();
      if (error) fail(error);
      // Anahtar değerleri log'a yazılmaz.
      await logAudit(user.email, "ADMIN", "AI_SETTING_UPDATED", "ai_settings", key, {
        key,
        masked: key.toLowerCase().includes("key") || key.toLowerCase().includes("secret"),
      });
      return Response.json({ ok: true, setting: row ? { key: row.key, value: row.value } : null });
    }
    /* FAZ 13 — Sektörel KDV politikası kaydet (ekle/güncelle). RLS: yalnız admin yazar.
     * applyToSectorDefault=true ve kategori='' ise yeni oran, sektör varsayılanını kullanan
     * (kdv_rate_source='sector_default') işletmelere uygulanır; manuel/admin oranlara DOKUNULMAZ. */
    case "kdv_policy_save": {
      const sectorKey = normalizeSectorKey(body.sectorKey ?? body.sector);
      if (!sectorKey) throw new ActionError(422, "Sektör anahtarı gerekli (ör. restoran, kafe, pastane).");
      const category = String(body.category ?? "").trim().toLocaleLowerCase("tr-TR").slice(0, 60);
      const rawRate = String(body.rate ?? "").replace(",", ".").trim();
      if (rawRate === "" || !isValidKdvRate(Number(rawRate)))
        throw new ActionError(422, "KDV oranı 0 ile 100 arasında olmalı (en fazla 2 ondalık).");
      const rate = roundRate(Number(rawRate));
      const label = body.label ? String(body.label).trim().slice(0, 160) : "";
      const legalBasis = body.legalBasis ? String(body.legalBasis).trim().slice(0, 400) : null;
      const active = body.active !== false;
      const nowIso = new Date().toISOString();
      const rowPayload: Row = {
        sector_key: sectorKey, category, rate, label, legal_basis: legalBasis, active, updated_by: user.id, updated_at: nowIso,
      };
      let savedId = id;
      if (id) {
        const { data: row, error } = await client.from("kdv_rate_policies").update(rowPayload).eq("id", id).select("id").maybeSingle();
        if (error) fail(error);
        if (!row) throw new ActionError(404, "KDV politikası bulunamadı.");
      } else {
        const { data: row, error } = await client
          .from("kdv_rate_policies").upsert(rowPayload, { onConflict: "sector_key,category" }).select("id").maybeSingle();
        if (error) fail(error);
        if (!row) throw new ActionError(400, "KDV politikası kaydedilemedi.");
        savedId = str(row.id);
      }
      let applied = 0;
      if (body.applyToSectorDefault === true && category === "" && active) {
        const { data: bizRows, error: berr } = await client
          .from("businesses")
          .update({ kdv_rate: rate, kdv_verified_at: nowIso, kdv_needs_review: false })
          .eq("sector_key", sectorKey)
          .eq("kdv_rate_source", "sector_default")
          .select("id");
        if (berr) fail(berr);
        applied = (bizRows ?? []).length;
      }
      await logAudit(user.email, "ADMIN", "KDV_POLICY_UPDATED", "kdv_rate_policies", savedId, {
        sectorKey, category, rate, active, appliedBusinesses: applied,
      });
      if (applied > 0) {
        await logAudit(user.email, "ADMIN", "KDV_POLICY_APPLIED", "businesses", savedId, { sectorKey, rate, appliedBusinesses: applied });
      }
      return Response.json({ ok: true, id: savedId, applied });
    }
    /* FAZ 13 — Tek işletmeye yönetici KDV oranı atama (inceleme bekleyenler dahil).
     * Kaynak 'admin' olur; sonraki içe aktarmalar bu oranı EZMEZ. */
    case "business_kdv_set": {
      const businessId = String(body.businessId ?? id);
      if (!businessId) throw new ActionError(400, "İşletme gerekli.");
      const rawRate = String(body.rate ?? "").replace(",", ".").trim();
      if (rawRate === "" || !isValidKdvRate(Number(rawRate)))
        throw new ActionError(422, "KDV oranı 0 ile 100 arasında olmalı (en fazla 2 ondalık).");
      const rate = roundRate(Number(rawRate));
      const { data: cur, error: cerr } = await client
        .from("businesses").select("id, name, kdv_rate, kdv_rate_source").eq("id", businessId).maybeSingle();
      if (cerr) fail(cerr);
      if (!cur) throw new ActionError(404, "İşletme bulunamadı.");
      const nowIso = new Date().toISOString();
      const { error } = await client
        .from("businesses")
        .update({ kdv_rate: rate, kdv_rate_source: "admin", kdv_verified_at: nowIso, kdv_needs_review: false })
        .eq("id", businessId);
      if (error) fail(error);
      await logAudit(user.email, "ADMIN", "KDV_RATE_ADMIN_SET", "businesses", businessId, {
        name: cur.name, from: cur.kdv_rate == null ? null : Number(cur.kdv_rate), previousSource: cur.kdv_rate_source ?? null,
        to: rate, source: "admin",
      });
      return Response.json({ ok: true });
    }
    default:
      throw new ActionError(400, "Bilinmeyen yönetici işlemi.");
  }
}

/* ================================================================== *
 * AFFILIATE (/api/affiliate)
 * ================================================================== */

export async function affiliateClick(user: SessionUserLite | null, offerId: string, channel: string) {
  const client = await sb();
  const { data: offer } = await client.from("affiliate_offers").select("*").eq("id", offerId).limit(1).maybeSingle();
  if (!offer) throw new ActionError(404, "Fırsat bulunamadı.");
  if (str(offer.status) !== "ACTIVE") throw new ActionError(409, "Bu fırsat şu an aktif değil.");
  if (offer.ends_at && new Date(String(offer.ends_at)) < new Date()) throw new ActionError(409, "Bu fırsatın süresi dolmuş.");

  // Ağın tıklama parametresi (fırsatta yoksa varsayılan olarak kullanılır).
  let networkClickParam: string | null = null;
  if (offer.network_id) {
    const { data: net } = await client.from("affiliate_networks").select("click_param").eq("id", String(offer.network_id)).maybeSingle();
    networkClickParam = net ? str((net as Row).click_param) || null : null;
  }

  const clickId = `dv-${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
  const { error } = await client.from("affiliate_clicks").insert({
    offer_id: offerId,
    user_id: user?.id ?? null,
    click_id: clickId,
    channel: String(channel).slice(0, 24),
    confirmed_outbound: false,
  });
  if (error) fail(error);
  await client.rpc("dv_offer_bump", { p_offer_id: offerId });
  await trackEvent("affiliate_click", {
    userId: user?.id ?? null,
    meta: { offerId, clickId, merchant: offer.merchant },
  });

  // Çıkış bağlantısı SUNUCUDA üretilir (referral şablonu + click_id).
  const outbound = buildOutboundUrl({
    destinationUrl: str(offer.destination_url),
    trackingUrl: offer.tracking_url ? str(offer.tracking_url) : null,
    clickParam: offer.click_param ? str(offer.click_param) : null,
    networkClickParam,
    clickId,
    userId: user?.id ?? null,
    offerId,
  });

  return Response.json({
    ok: true,
    clickId,
    destinationUrl: outbound,
    merchant: offer.merchant,
    disclosure: offer.disclosure,
    notice:
      "DampingVar'dan ayrılıyorsun. Alışveriş, ödeme ve teslimat tamamen satıcının sitesinde gerçekleşir.",
  });
}

export async function affiliateConfirmOutbound(user: SessionUserLite | null, clickId: string) {
  const client = await sb();
  const { error } = await client.rpc("dv_affiliate_confirm", { p_click_id: clickId });
  if (error) fail(error, "Tıklama kaydı bulunamadı.");
  await trackEvent("affiliate_outbound", { userId: user?.id ?? null, meta: { clickId } });
  return Response.json({ ok: true, clickId });
}

export async function affiliateAdminAction(user: SessionUserLite, body: Row) {
  const client = await sb();
  const action = String(body.action ?? "");

  if (action === "report-conversion") {
    const offerId = String(body.offerId ?? "");
    const idempotencyKey = String(body.idempotencyKey ?? "").trim();
    if (!idempotencyKey) throw new ActionError(400, "Idempotency anahtarı zorunlu (tekrarlanan raporlar çoğaltılmaz).");
    const { data: existing } = await client
      .from("affiliate_conversions")
      .select("*")
      .eq("idempotency_key", idempotencyKey)
      .limit(1);
    if (existing?.length) return Response.json({ ok: true, duplicate: true, conversion: existing[0] });

    const commission = body.commissionCents == null ? null : Math.max(0, Math.round(Number(body.commissionCents)));
    const { data: row, error } = await client
      .from("affiliate_conversions")
      .insert({
        offer_id: offerId || null,
        click_id: body.clickId ? String(body.clickId) : null,
        network_id: body.networkId ? String(body.networkId) : null,
        status: "REPORTED",
        commission_cents: commission,
        currency: ["TRY", "USD", "GEL", "EUR"].includes(String(body.currency)) ? String(body.currency) : "TRY",
        source: body.source === "MANUAL_ENTRY" ? "MANUAL_ENTRY" : "NETWORK_REPORT",
        network_reference: body.networkReference ? String(body.networkReference).slice(0, 120) : null,
        idempotency_key: idempotencyKey,
        reported_at: new Date().toISOString(),
        note: body.note ? String(body.note).slice(0, 400) : null,
      })
      .select("*")
      .maybeSingle();
    if (error || !row) fail(error);
    await trackEvent("conversion_reported", { userId: null, meta: { offerId, source: row.source } });
    await logAudit(user.email, "ADMIN", "AFFILIATE_CONVERSION_REPORTED", "affiliate_conversions", row.id, {
      source: row.source,
      commissionCents: row.commission_cents,
    });
    return Response.json({ ok: true, conversion: cam(row as Row) });
  }

  if (action === "conversion-status") {
    const status = String(body.status ?? "");
    if (!["REPORTED", "PENDING", "APPROVED", "REJECTED", "REVERSED", "PAID"].includes(status))
      throw new ActionError(400, "Geçersiz komisyon durumu.");
    const patch: Row = {
      status,
      decided_at: status === "PENDING" || status === "REPORTED" ? null : new Date().toISOString(),
      paid_at: status === "PAID" ? new Date().toISOString() : null,
    };
    if (body.note) patch.note = String(body.note).slice(0, 400);
    const { data: row, error } = await client
      .from("affiliate_conversions")
      .update(patch)
      .eq("id", String(body.id ?? ""))
      .select("*")
      .maybeSingle();
    if (error) fail(error);
    if (!row) throw new ActionError(404, "Komisyon kaydı bulunamadı.");
    await trackEvent("commission_status_changed", { meta: { id: row.id, status } });
    await logAudit(user.email, "ADMIN", `COMMISSION_${status}`, "affiliate_conversions", str(row.id), {});
    return Response.json({ ok: true, conversion: cam(row as Row) });
  }

  if (action === "network-status") {
    const status = String(body.status ?? "");
    if (!["NOT_CONNECTED", "PENDING_CREDENTIALS", "CONNECTED", "SUSPENDED"].includes(status))
      throw new ActionError(400, "Geçersiz ağ durumu.");
    const patch: Row = { status };
    if (body.notes) patch.notes = String(body.notes).slice(0, 500);
    if (status === "CONNECTED") patch.last_sync_at = new Date().toISOString();
    const { data: row, error } = await client
      .from("affiliate_networks")
      .update(patch)
      .eq("id", String(body.id ?? ""))
      .select("*")
      .maybeSingle();
    if (error) fail(error);
    if (!row) throw new ActionError(404, "Ağ bulunamadı.");
    await logAudit(user.email, "ADMIN", `AFFILIATE_NETWORK_${status}`, "affiliate_networks", str(row.id), {});
    return Response.json({ ok: true, network: cam(row as Row) });
  }

  if (action === "offer-status") {
    const status = String(body.status ?? "");
    if (!["ACTIVE", "PAUSED", "EXPIRED"].includes(status)) throw new ActionError(400, "Geçersiz durum.");
    const { data: row, error } = await client
      .from("affiliate_offers")
      .update({ status, last_updated: new Date().toISOString() })
      .eq("id", String(body.id ?? ""))
      .select("*")
      .maybeSingle();
    if (error) fail(error);
    if (!row) throw new ActionError(404, "Fırsat bulunamadı.");
    await logAudit(user.email, "ADMIN", `AFFILIATE_OFFER_${status}`, "affiliate_offers", row.id, {});
    return Response.json({ ok: true, offer: cam(row as Row) });
  }

  /* ------------------------ fırsat oluştur / güncelle ------------------------ */
  if (action === "offer-save") {
    const parsed = validateOfferInput(body);
    if (!parsed.ok) throw new ActionError(400, parsed.error);
    const v = parsed.value;
    const id = body.id ? String(body.id) : "";

    if (v.networkId) {
      const { data: net } = await client.from("affiliate_networks").select("id").eq("id", v.networkId).maybeSingle();
      if (!net) throw new ActionError(400, "Seçilen ağ/marka bulunamadı.");
    }

    const patch: Row = {
      merchant: v.merchant,
      brand: v.brand,
      title: v.title,
      description: v.description,
      image_url: v.imageUrl,
      video_url: v.videoUrl,
      category: v.category,
      country: v.country,
      network_id: v.networkId,
      integration_type: v.integrationType,
      destination_url: v.destinationUrl,
      tracking_url: v.trackingUrl,
      click_param: v.clickParam,
      currency: v.currency,
      price_cents: v.priceCents,
      price_verified: v.priceVerified,
      commission_terms: v.commissionTerms,
      commission_rate_percent: v.commissionRatePercent,
      commission_fixed_cents: v.commissionFixedCents,
      cookie_days: v.cookieDays,
      disclosure: v.disclosure,
      terms: v.terms,
      exclusions: v.exclusions,
      starts_at: v.startsAt,
      ends_at: v.endsAt,
      is_sponsored: v.isSponsored,
      status: v.status,
      is_sample: false, // admin tanımlı kayıt = gerçek mod
      last_updated: new Date().toISOString(),
    };

    if (id) {
      const { data: row, error } = await client.from("affiliate_offers").update(patch).eq("id", id).select("*").maybeSingle();
      if (error) fail(error);
      if (!row) throw new ActionError(404, "Fırsat bulunamadı.");
      await logAudit(user.email, "ADMIN", "AFFILIATE_OFFER_UPDATED", "affiliate_offers", id, { merchant: v.merchant, integration: v.integrationType });
      return Response.json({ ok: true, offer: cam(row as Row) });
    }

    const baseSlug = slugifyTr(`${v.merchant}-${v.title}`) || "firsat";
    for (let attempt = 0; attempt < 4; attempt++) {
      const slug = attempt === 0 ? baseSlug : `${baseSlug}-${randomBytes(2).toString("hex")}`;
      const { data: row, error } = await client.from("affiliate_offers").insert({ ...patch, slug }).select("*").maybeSingle();
      if (!error && row) {
        await logAudit(user.email, "ADMIN", "AFFILIATE_OFFER_CREATED", "affiliate_offers", str(row.id), { merchant: v.merchant, integration: v.integrationType });
        return Response.json({ ok: true, offer: cam(row as Row) });
      }
      if (error && !/duplicate|unique|23505/i.test(error.message)) fail(error);
    }
    throw new ActionError(409, "Benzersiz bağlantı adı üretilemedi; başlığı değiştirip tekrar deneyin.");
  }

  /* ------------------------------ fırsat sil -------------------------------- */
  if (action === "offer-delete") {
    const id = String(body.id ?? "");
    const [{ count: clickCount }, { count: convCount }] = await Promise.all([
      client.from("affiliate_clicks").select("id", { count: "exact", head: true }).eq("offer_id", id),
      client.from("affiliate_conversions").select("id", { count: "exact", head: true }).eq("offer_id", id),
    ]);
    if ((clickCount ?? 0) > 0 || (convCount ?? 0) > 0) {
      throw new ActionError(409, "Bu fırsatın tıklama/dönüşüm kaydı var; geçmiş korunur. Silmek yerine 'Süresi doldu' yapın.");
    }
    const { error } = await client.from("affiliate_offers").delete().eq("id", id);
    if (error) fail(error);
    await logAudit(user.email, "ADMIN", "AFFILIATE_OFFER_DELETED", "affiliate_offers", id, {});
    return Response.json({ ok: true });
  }

  /* --------------------------- ağ / marka oluştur --------------------------- */
  if (action === "network-save") {
    const parsed = validateNetworkInput(body);
    if (!parsed.ok) throw new ActionError(400, parsed.error);
    const v = parsed.value;
    const patch: Row = {
      name: v.name,
      kind: v.kind,
      reporting_method: v.reportingMethod,
      commission_model: v.commissionModel,
      base_url: v.baseUrl,
      click_param: v.clickParam,
      default_cookie_days: v.defaultCookieDays,
      notes: v.notes,
    };
    const id = body.id ? String(body.id) : "";
    if (id) {
      const { data: row, error } = await client.from("affiliate_networks").update(patch).eq("id", id).select("*").maybeSingle();
      if (error) fail(error);
      if (!row) throw new ActionError(404, "Ağ bulunamadı.");
      await logAudit(user.email, "ADMIN", "AFFILIATE_NETWORK_UPDATED", "affiliate_networks", id, {});
      return Response.json({ ok: true, network: cam(row as Row) });
    }
    const { data: row, error } = await client.from("affiliate_networks").insert(patch).select("*").maybeSingle();
    if (error || !row) fail(error);
    await logAudit(user.email, "ADMIN", "AFFILIATE_NETWORK_CREATED", "affiliate_networks", str(row.id), { name: v.name });
    return Response.json({ ok: true, network: cam(row as Row) });
  }

  /* ----------------- postback token üret / yenile (yalnız admin) ------------- */
  if (action === "network-token") {
    const id = String(body.id ?? "");
    const { data: net } = await client.from("affiliate_networks").select("id").eq("id", id).maybeSingle();
    if (!net) throw new ActionError(404, "Ağ bulunamadı.");
    const token = randomBytes(24).toString("hex");
    const { error } = await client
      .from("affiliate_network_secrets")
      .upsert({ network_id: id, postback_token: token, rotated_at: new Date().toISOString() }, { onConflict: "network_id" });
    if (error) fail(error);
    await logAudit(user.email, "ADMIN", "AFFILIATE_NETWORK_TOKEN_ROTATED", "affiliate_networks", id, {});
    // Token yalnızca bu yanıtta gösterilir; veritabanından okunabilir (yalnız admin RLS).
    return Response.json({ ok: true, token });
  }

  throw new ActionError(400, "Bilinmeyen işlem.");
}

export async function affiliateActiveCount() {
  const client = await sb();
  const { count } = await client
    .from("affiliate_offers")
    .select("id", { count: "exact", head: true })
    .eq("status", "ACTIVE");
  return Response.json({ ok: true, count: count ?? 0 });
}

/* ================================================================== *
 * AI (/api/ai) — içerik üretimi taslak olarak kalır; yayın onayı ayrıdır
 * ================================================================== */

export async function aiInsertContent(actor: BusinessActorLite, values: Row) {
  const client = await sb();
  const { data, error } = await client
    .from("ai_contents")
    .insert({ ...values, business_id: actor.businessId })
    .select("*")
    .maybeSingle();
  if (error || !data) fail(error);
  return cam(data as Row) as Row;
}

export async function aiDeletePlan(actor: BusinessActorLite) {
  const client = await sb();
  const { data: existing } = await client.from("marketing_plans").select("id").eq("business_id", actor.businessId);
  for (const p of existing ?? []) {
    await client.from("marketing_plan_days").delete().eq("plan_id", str(p.id));
    await client.from("marketing_plans").delete().eq("id", str(p.id));
  }
}

export async function aiInsertPlan(actor: BusinessActorLite, values: Row, days: Row[]) {
  const client = await sb();
  const { data: plan, error } = await client
    .from("marketing_plans")
    .insert({ ...values, business_id: actor.businessId })
    .select("*")
    .maybeSingle();
  if (error || !plan) fail(error);
  if (days.length) {
    const { error: daysError } = await client
      .from("marketing_plan_days")
      .insert(days.map((d) => ({ ...d, plan_id: str(plan.id) })));
    if (daysError) fail(daysError);
  }
  return cam(plan as Row) as Row;
}

/* ================================================================== *
 * AI BÜYÜME ASİSTANI (20.10.2026 isteği) — /api/ai içinde çağrılır.
 *  * Öneri yalnızca PROPOSED'dır; hiçbir öneri otomatik kampanya/reklam
 *    YARATMAZ. Yalnızca sahibin "Evet" cevabı görev oluşturur.
 *  * "Hayır" ret nedeniyle kaydedilir; aynı başlık BİR DAHA sunulmaz,
 *    alternatif öneri üretilir.
 *  * Bildirimler MEVCUT notifications altyapısında; yinelenen bildirim
 *    (aynı kullanıcı+kind+başlık) engellenir.
 * ================================================================== */

export async function bizNotify(userId: string, kind: string, title: string, body: string | null, link: string | null) {
  const client = await sb();
  const { data: dup } = await client
    .from("notifications")
    .select("id")
    .eq("user_id", userId)
    .eq("kind", kind)
    .eq("title", title)
    .limit(1);
  if ((dup ?? []).length) return null; // yinelenen bildirim önleme
  const { data: row, error } = await client
    .from("notifications")
    .insert({ user_id: userId, kind, title, body, link })
    .select("*")
    .maybeSingle();
  if (error) fail(error);
  return row as Row;
}

export async function growthInsertRec(
  actor: BusinessActorLite,
  d: {
    area: string;
    title: string;
    problem: string;
    why: string;
    benefit: string;
    cost: string;
    materials: string;
    steps: string[];
    plan: Record<string, unknown>;
    alternative_for?: string | null;
  }
) {
  const client = await sb();
  const { data: row, error } = await client
    .from("growth_recommendations")
    .insert({
      business_id: actor.businessId,
      created_by_user: actor.userId,
      area: d.area,
      title: d.title.slice(0, 160),
      problem: d.problem.slice(0, 1200),
      why: d.why.slice(0, 2000),
      benefit: d.benefit.slice(0, 1200),
      cost: d.cost.slice(0, 800),
      materials: d.materials.slice(0, 800),
      steps: d.steps.slice(0, 12),
      plan: d.plan,
      status: "PROPOSED",
      alternative_for: d.alternative_for ?? null,
    })
    .select("*")
    .maybeSingle();
  if (error || !row) fail(error);
  return row as Row;
}

export async function growthAnswer(
  actor: BusinessActorLite,
  body: Row,
  snapshot: BusinessSnapshot,
  extras: GrowthExtras,
  existing: ExistingRec[]
) {
  const client = await sb();
  const id = String(body.id ?? "");
  const answer = String(body.answer ?? "");
  if (!["yes", "no"].includes(answer)) throw new ActionError(400, "Geçersiz cevap (yes/no).");
  const { data: rec } = await client.from("growth_recommendations").select("*").eq("id", id).maybeSingle();
  if (!rec) throw new ActionError(404, "Öneri bulunamadı.");
  if (str(rec.business_id) !== actor.businessId) throw new ActionError(403, "Bu öneri size ait değil.");
  if (str(rec.status) !== "PROPOSED") throw new ActionError(409, "Bu önerinin cevabı zaten kaydedilmiş.");
  const reason = body.reason ? String(body.reason).slice(0, 300) : null;
  const nowIso = new Date().toISOString();

  if (answer === "yes") {
    const plan = (rec.plan ?? {}) as Row;
    const kind = str(plan.kind);
    // İçerik önerilerinde taslaklar SUNUCUDA hemen hazırlanır (görev adım 6).
    let contentsGenerated = false;
    if (kind === "content") {
      const aiAction = str(plan.aiAction);
      try {
        if (aiAction === "social") {
          const c = generateSocial(snapshot, "Instagram");
          await aiInsertContent(actor, { ...c, status: "DRAFT" });
          contentsGenerated = true;
        } else if (aiAction === "story") {
          const c = generateStory(snapshot);
          await aiInsertContent(actor, { ...c, status: "DRAFT" });
          contentsGenerated = true;
        } else if (aiAction === "ads") {
          for (const v of generateAdVariants(snapshot)) {
            await aiInsertContent(actor, {
              kind: "AD",
              platform: "DampingVar Reklam Ağı",
              title: `Reklam ${v.variant} — ${v.angle}`,
              body: `${v.headline}\n\n${v.body}\n\nNot: Ücretli reklam yayını yönetici onayı olmadan başlamaz.`,
              cta: "Kampanya koşullarını gör",
              variant: v.variant,
              meta: { angle: v.angle, headline: v.headline, source: "growth_assistant" },
              status: "DRAFT",
            });
          }
          contentsGenerated = true;
        } else if (aiAction === "video") {
          const sc = generateVideoScript(snapshot);
          await aiInsertContent(actor, {
            kind: "VIDEO",
            platform: "Instagram Reels / TikTok",
            title: sc.title,
            body: sc.scenes.map((s) => `${s.time} — ${s.visual}\nSeslendirme: ${s.voiceover}`).join("\n\n"),
            cta: sc.cta,
            meta: { durationSec: sc.durationSec, scenes: sc.scenes, source: "growth_assistant" },
            status: "DRAFT",
          });
          contentsGenerated = true;
        }
      } catch {
        contentsGenerated = false; // içerik üretimi başarısızsa görev NEW kalır
      }
    }
    const tasks = growthTaskTemplate(plan as unknown as GrowthPlan, contentsGenerated);
    const { data: updated, error } = await client
      .from("growth_recommendations")
      .update({ status: "ACCEPTED", answered_at: nowIso, tasks })
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) fail(error);
    await bizNotify(
      actor.userId,
      "CAMPAIGN",
      "Büyüme önerisi kabul edildi — görevlerin hazır",
      `${str(rec.title)} için görev listesi oluşturuldu.${contentsGenerated ? " AI içerik taslakları da hazır (AI Pazarlama listesinde)." : ""}`,
      kind === "campaign" ? "/panel?s=campaigns" : kind === "ad" ? "/panel?s=advertising" : "/panel?s=ai"
    );
    await logAudit(actor.email, actor.staffRole, "GROWTH_ANSWER_YES", "growth_recommendations", id, { title: str(rec.title) });
    return Response.json({ ok: true, recommendation: cam(updated as Row), contentsGenerated, planKind: kind });
  }

  // RED: neden kaydedilir + motor alternatif üretir; aynı başlık tekrar SUNULMAZ.
  const alt = growthAlternative(snapshot, extras, existing, str(rec.title));
  let altRow: Row | null = null;
  if (alt) {
    try {
      altRow = await growthInsertRec(actor, { ...alt, alternative_for: id });
    } catch {
      altRow = null; // aynı başlık açıkken DB unique index engelledi → sorun değil
    }
  }
  const { data: updated, error } = await client
    .from("growth_recommendations")
    .update({ status: "REJECTED", rejected_reason: reason, answered_at: nowIso })
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (error) fail(error);
  await bizNotify(
    actor.userId,
    "CAMPAIGN",
    altRow ? "Öneri reddedildi — alternatif hazır" : "Öneri reddedildi",
    altRow ? `${str(altRow.title)} adlı alternatifi inceleyebilirsin.` : `${str(rec.title)} kaydedildi; bu başlık bir daha sunulmayacak.`,
    "/panel?s=ai"
  );
  await logAudit(actor.email, actor.staffRole, "GROWTH_ANSWER_NO", "growth_recommendations", id, {
    title: str(rec.title),
    reason: reason ?? "",
    alternative: altRow ? str(altRow.title) : null,
  });
  return Response.json({ ok: true, recommendation: cam(updated as Row), alternative: altRow ? cam(altRow) : null });
}

const GROWTH_TASK_STATUSES = ["NEW", "IN_PROGRESS", "WAITING_OWNER", "WAITING_APPROVAL", "WAITING_PUBLISH", "DONE", "CANCELLED"];

export async function growthTaskUpdate(actor: BusinessActorLite, body: Row) {
  const client = await sb();
  const id = String(body.id ?? "");
  const step = Math.max(1, Math.min(11, Math.round(Number(body.step ?? 0))));
  const status = String(body.status ?? "");
  if (!step) throw new ActionError(400, "Görev adımı gerekli.");
  if (!GROWTH_TASK_STATUSES.includes(status)) throw new ActionError(400, "Geçersiz görev durumu.");
  const { data: rec } = await client.from("growth_recommendations").select("*").eq("id", id).maybeSingle();
  if (!rec) throw new ActionError(404, "Öneri bulunamadı.");
  if (str(rec.business_id) !== actor.businessId) throw new ActionError(403, "Bu öneri size ait değil.");
  if (!["ACCEPTED", "COMPLETED"].includes(str(rec.status))) throw new ActionError(409, "Yalnızca kabul edilmiş önerinin görevleri güncellenebilir.");
  const tasks = Array.isArray(rec.tasks) ? ([...rec.tasks] as Row[]) : [];
  const idx = tasks.findIndex((t) => Math.round(Number(t.step)) === step);
  if (idx < 0) throw new ActionError(404, "Görev bulunamadı.");
  const prev = tasks[idx] ?? {};
  tasks[idx] = {
    ...prev,
    status,
    sourceTable: body.sourceTable != null ? String(body.sourceTable).slice(0, 60) : (prev.sourceTable ?? null),
    sourceId: body.sourceId != null ? String(body.sourceId).slice(0, 80) : (prev.sourceId ?? null),
  };
  const allDone = tasks.every((x) => ["DONE", "CANCELLED"].includes(String(x.status)));
  const { data: updated, error } = await client
    .from("growth_recommendations")
    .update({ tasks, ...(allDone ? { status: "COMPLETED" } : {}) })
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (error) fail(error);
  await logAudit(actor.email, actor.staffRole, "GROWTH_TASK_UPDATED", "growth_recommendations", id, { step, status });
  return Response.json({ ok: true, recommendation: cam(updated as Row) });
}

/** Bildirimleri okundu işaretle (mevcut notifications tablosu; yalnızca kendi satırları). */
export async function growthNotificationsRead(actor: BusinessActorLite, body: Row) {
  const client = await sb();
  const mode = String(body.read ?? "all");
  let q = client.from("notifications").update({ read: true }).eq("user_id", actor.userId).eq("read", false);
  if (mode === "one" && body.id) q = q.eq("id", String(body.id));
  const { error } = await q;
  if (error) fail(error);
  return Response.json({ ok: true });
}

/** AI ayar anahtarları (RLS: yalnızca yönetici görür; diğerleri boş liste alır). */
export async function aiSettingsOverview() {
  const client = await sb();
  const { data, error } = await client.from("ai_settings").select("*");
  const rows = error ? [] : ((data ?? []) as Row[]);
  // FAZ 3 — sağlayıcı tanılama: yalnızca ortam değişkeninin VARLIĞI/ADI döner,
  // API anahtarı asla gövdeye yazılmaz (erişilebilirlik doğrulaması için).
  const gemini = geminiDiagnostics();
  return Response.json({
    ok: true,
    provider: gemini.configured ? "google-gemini (+local-template-engine fallback)" : "local-template-engine",
    model: gemini.configured ? gemini.model : "dampingvar-marketing-v1",
    gemini,
    socialPublishing: "NOT_CONNECTED",
    videoGeneration: "NOT_CONNECTED",
    note: "Sağlayıcı anahtarları yalnızca sunucu tarafında okunur; tarayıcıya gönderilmez.",
    settings: rows.map((s) => ({ key: s.key, description: s.description })),
  });
}
