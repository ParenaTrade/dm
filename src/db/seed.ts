import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  coupons,
  games,
  libraryItems,
  liveEvents,
  liveStreamers,
  planPrices,
  plans,
  subscriptions,
  users,
} from "@/db/schema";
import { hashPassword, licenseKey } from "@/lib/password";

const PLAN_SEED = [
  {
    slug: "tam-erisim",
    name: "Tam Erişim",
    kind: "full",
    tagline: "Yayındaki tüm oyunlar tek üyelikte",
    priceCents: 1799,
    currency: "USD",
    interval: "month",
    durationDays: 30,
    highlighted: true,
    sortOrder: 1,
    features: [
      "Tüm oyunlar + sonradan eklenen tüm oyunlar açık",
      "Maxi Widget dahil: ek program gerekmez",
      "Yeni çıkan oyunlar ek ücret olmadan gelir",
      "Bilgisayardan (LIVE Studio, OBS) ya da telefondan yayın",
      "Halay, horon, kına, yarış, bilgi yarışması: hepsi açık",
      "Aylık abonelik — tek tıkla iptal",
    ],
  },
  {
    slug: "tek-oyun",
    name: "Tek Oyun",
    kind: "single",
    tagline: "Sadece yayınlayacağın oyun",
    priceCents: 24900,
    currency: "TRY",
    interval: "once",
    durationDays: 30,
    highlighted: false,
    sortOrder: 2,
    features: [
      "Yalnızca oynayacağın oyunu 30 günlüğüne aç",
      "İstersen kalan süreni başka bir oyuna taşı",
      "Lisans anında TikTok hesabına tanımlanır",
      "Maxi Widget kullanımı dahil",
    ],
  },
  {
    slug: "ajans",
    name: "Ajans Paketi",
    kind: "agency",
    tagline: "Yayıncı ekibin için toplu erişim",
    priceCents: 149900,
    currency: "TRY",
    interval: "month",
    durationDays: 30,
    highlighted: false,
    sortOrder: 3,
    features: [
      "Bütün oyunlar tüm yayıncılar için tek ödemeyle açık",
      "Ajans panelinden yayıncı ekle, çıkar",
      "Kimin hangi oyunu yayınladığını gör",
      "Öncelikli WhatsApp desteği",
    ],
  },
  {
    slug: "maxi-widget",
    name: "Maxi Widget",
    kind: "widget",
    tagline: "Hediye, yorum ve beğeni efektleri",
    priceCents: 25000,
    currency: "TRY",
    interval: "month",
    durationDays: 30,
    highlighted: false,
    sortOrder: 4,
    features: [
      "Hediye, takip, beğeni ve yorum efekti ekranda",
      "Sesli yorum ve tuş takımı tek yerde",
      "Oyun içinde ve oyunsuz yayında çalışır",
      "Tam Erişim aboneliklerine dahildir",
    ],
  },
  {
    slug: "deneme",
    name: "7 Gün Deneme",
    kind: "full",
    tagline: "Kart istemez, ücretsiz dene",
    priceCents: 0,
    currency: "TRY",
    interval: "once",
    durationDays: 7,
    highlighted: false,
    sortOrder: 5,
    features: [
      "7 gün boyunca seçili oyunlar açık",
      "Maxi Widget sınırlı süreyle açık",
      "Kurulum desteği WhatsApp'tan",
    ],
  },
];

type SeedGame = {
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  category: string;
  coverUrl: string;
  accent: string;
  isFree?: boolean;
  featured?: boolean;
  badge?: string;
  playerCount: number;
  likeCount: number;
  tags: string[];
  howToPlay: string[];
};

const GAME_SEED: SeedGame[] = [
  {
    // TikBox altyapısındaki örnek oyun
    slug: "bas-gaza",
    title: "BAS GAZA – 81 İl Türkiye Şampiyonası",
    subtitle: "81 ilin yarıştığı interaktif şampiyona",
    description:
      "81 ilin yarıştığı, yorum ve hediyelerle yönetilen interaktif TikTok LIVE yarışması. İzleyicilerin yorumuyla ilini seçer, hediyelerle ilini öne çıkarır.",
    category: "Yarışma",
    coverUrl: "",
    accent: "#ff3d68",
    badge: "TikBox",
    playerCount: 0,
    likeCount: 0,
    tags: ["Yorumla katıl", "81 il", "Yarışma"],
    howToPlay: [
      "Oyunu aç ve TikTok hesabını bağla.",
      "İzleyiciden yorumla ilini yazmasını iste.",
      "Hediyeler ilini öne çıkarır.",
      "Şampiyon il yayın sonunda ilan edilir.",
    ],
  },
  {
    slug: "harita-fethi-2",
    title: "Harita Fethi 2",
    subtitle: "Ülke ülke, kıta kıta fethet",
    description:
      "Yorum yazan izleyicilerin kendi ülkelerini seçer, bayrağını diker. Beğeni sayısı yükseldikçe imparatorluğun büyür, harita tamamen senin rengine döner. Her yeni bölge, ekranda yeni bir fetih animasyonu açar.",
    category: "Strateji",
    coverUrl: "/games/fetih-hikayesi.jpg",
    accent: "#f2b45c",
    featured: true,
    badge: "Yeni oyun",
    playerCount: 128_400,
    likeCount: 24_900,
    tags: ["Yorumla katıl", "Harita", "Yarışma"],
    howToPlay: [
      "Oyunu aç ve TikTok hesabını bağla.",
      "Yayında izleyiciden ülke/kıta iste.",
      "Yoruma \"Türkiye\", \"Brezilya\" yazan oyuna dahil olur.",
      "Beğeni ve hediyeler ekstra asker kazandırır.",
      "Fethedilen bölge ekranda 3 saniye büyütülür.",
    ],
  },
  {
    slug: "kaleler-kusatmasi",
    title: "Kaleler Kuşatması",
    subtitle: "Mancınıklarla en yüksek kaleyi yık",
    description:
      "İzleyiciler yorumla mancınık yağmuru başlatır, hediye gönderen ağır top atışı kazanır. Yayında takım takım yarış, kaleyi ilk yıkan takım ekranda taç takar.",
    category: "Aksiyon",
    coverUrl: "/games/kale-kusatmasi.jpg",
    accent: "#7dc2ff",
    featured: true,
    playerCount: 96_200,
    likeCount: 18_420,
    tags: ["Takım vs takım", "Hediye kazancı", "2 dk kurulum"],
    howToPlay: [
      "Oyunu yayına ekle, takımları belirle.",
      "Yorumlar atış yönünü ve gücünü versin.",
      "Hediyeler özel kuşatma araçları açar.",
      "En çok hasar veren yayıncı ekranında görünür.",
    ],
  },
  {
    slug: "renkli-mahalle",
    title: "Renkli Mahalle",
    subtitle: "Mahalleyi birlikte rengârenk yap",
    description:
      "Yorumla renk seç, beğeniyle boya kapasitesini artır. Izleyicilerin oyları mahalleyi adım adım renklendirir; tamamlanan sokakta havai fişek gösterisi başlar.",
    category: "Arcade",
    coverUrl: "/games/mahalle-temizleme.jpg",
    accent: "#ff6ec7",
    featured: true,
    playerCount: 74_800,
    likeCount: 15_010,
    tags: ["Yorumla oyna", "Rahatlatıcı", "Görsel efekt"],
    howToPlay: [
      "Yayını başlat, oyunu ekranda aç.",
      "İzleyici yoruma renk adı yazsın.",
      "Beğeniler fırça boyutunu büyütür.",
      "Sokak tamamlanınca yeni bölge açılır.",
    ],
  },
  {
    slug: "turbo-yaris",
    title: "Turbo Yarış",
    subtitle: "Herkes kendi şeridinde, son tur heyecan",
    description:
      "Yoruma yazan her izleyici pistte bir araba sahibi olur. Beğeniler nitro, hediyeler turbo açıp rakiplerini geride bırakır. Her tur yaklaşık 90 saniye sürer.",
    category: "Yarış",
    coverUrl: "/games/turbo-yaris.jpg",
    accent: "#ffa14a",
    featured: true,
    playerCount: 63_500,
    likeCount: 12_880,
    tags: ["Yorumla katıl", "Nitro", "Hediye = turbo"],
    howToPlay: [
      "Oyunu başlat ve tur sayısını seç.",
      "İzleyici \"ben\" yazarak yarışa girer.",
      "Beğeniler nitro barını doldurur.",
      "Hediyeler rakibe lastik patlatma etkisi verir.",
    ],
  },
  {
    slug: "cikolata-fabrikasi",
    title: "Çikolata Fabrikası",
    subtitle: "Banttan çikolata, izleyiciden sipariş",
    description:
      "Yorumla sipariş al, paketleyip banttan çıkar. Hediye gönderen izleyici özel kutulu çikolata kazanır ve ekranda kendi adı görünür.",
    category: "Simülasyon",
    coverUrl: "/games/cikolata-fabrikasi.jpg",
    accent: "#c084fc",
    featured: true,
    playerCount: 52_900,
    likeCount: 9_540,
    tags: ["Simülasyon", "Hediye", "Sıra sistemi"],
    howToPlay: [
      "Fabrikayı aç, bant hızını belirle.",
      "Yoruma sipariş yazan izleyici kuyruğa girer.",
      "Beğeniler üretim hızını artırır.",
      "Hediye = özel kutulu üretim.",
    ],
  },
  {
    slug: "kizlar-erkekler",
    title: "Kızlar Erkekler",
    subtitle: "Takımlar ve i̇kileler, halat çekme",
    description:
      "Klasik halat çekme oyunu. İzleyiciler yorumla takıma katılır, beğenilerle halatı çeker. Hile yapan yok çünkü sunucu tarafında hesaplanır.",
    category: "Parti",
    coverUrl: "/games/kizlar-erkekler.jpg",
    accent: "#ff5f8f",
    featured: true,
    playerCount: 88_100,
    likeCount: 20_230,
    tags: ["Takım", "Halay/horon", "Yayın dostu"],
    howToPlay: [
      "Takımları seç: Kızlar / Erkekler.",
      "Yoruma \"kızlar\" veya \"erkekler\" yazılır.",
      "Beğeniler halatı kendi tarafına çeker.",
      "Kazanan takım ekranda alkışlanır.",
    ],
  },
  {
    slug: "kum-dagi",
    title: "Kum Dağı",
    subtitle: "Kum ocağını büyüt, seviye atla",
    description:
      "İzleyici yorumları kamyonları çalıştırır. Beğeniler bant hızını artırır, hediyeler dev kamyon açar. Ekonomiyi yönet, tesisi en üst seviyeye taşı.",
    category: "Tycoon",
    coverUrl: "/games/kum-dagi.jpg",
    accent: "#f6c453",
    playerCount: 47_300,
    likeCount: 8_120,
    tags: ["Tycoon", "Ekonomi", "Yükseltme"],
    howToPlay: [
      "Tesisini kur ve bandı çalıştır.",
      "Yoruma yazan izleyici kamyon şoförü olur.",
      "Beğeniler yükseltme puanı kazandırır.",
      "Seviye atlayınca yeni bölge açılır.",
    ],
  },
  {
    slug: "dikkat-top",
    title: "Dikkat Top",
    subtitle: "Topu düşürmeden yukarı çıkar",
    description:
      "Hassas zamanlama oyunu. Yorumla platform aç, beğenilerle topu zıplat. Kısa turlarla yayın temposu hiç düşmez.",
    category: "Arcade",
    coverUrl: "/games/dikkat-top.jpg",
    accent: "#4ade80",
    playerCount: 39_600,
    likeCount: 7_480,
    tags: ["Refleks", "Kısa tur", "Yorumla kontrol"],
    howToPlay: [
      "Oyunu aç, ilk platformu göster.",
      "Yorumla platform yönünü seç.",
      "Beğeni = zıplama gücü.",
      "Top düşerse skor tablosu güncellenir.",
    ],
  },
  {
    slug: "fetih-hikayesi",
    title: "Fetih Hikayesi",
    subtitle: "Eğlence ve gösteri",
    description:
      "Tarihi bir şehri adım adım inşa et. İzleyici yorumlarıyla bina seçer, hediyelerle surları güçlendirir. Yayın sonunda şehrin panoraması ekranda döner.",
    category: "Strateji",
    coverUrl: "/games/fetih-hikayesi.jpg",
    accent: "#ffb86b",
    playerCount: 34_800,
    likeCount: 6_910,
    tags: ["Tarih", "İnşa", "Gösteri"],
    howToPlay: [
      "Şehir planını yükle.",
      "İzleyici yoruma bina adı yazar.",
      "Hediyeler sur ve kule açar.",
      "Finalde şehir sinematiği oynar.",
    ],
  },
  {
    slug: "tiktok-dilenci-simulatoru",
    title: "TikTok Dilenci Simülatörü",
    subtitle: "Ücretsiz ve tamamen otomatik canlı yayın oyunu",
    description:
      "Kıtlı bir hayat gecesi, bitmeyen bir mahalle sokağı, bir adam ve sadık köpeği. Yayın sırasında izleyicilerin yorumlarıyla adımların hızlanır; beğeniler daha fazla adım, hediyeler sadaka kazandırır.",
    category: "Hikâye",
    coverUrl: "",
    accent: "#7dd3fc",
    isFree: true,
    playerCount: 21_300,
    likeCount: 5_220,
    tags: ["Ücretsiz", "Türkçe ses", "Otomatik"],
    howToPlay: [
      "Ücretsiz oyunu kütüphanene ekle.",
      "Yayını başlat ve oyunu aç.",
      "Yoruma yazan izleyici yürüyüş hızını etkiler.",
      "Hediyeler yeni hikâye bölümü açar.",
    ],
  },
  {
    slug: "yibasi-corap-asma",
    title: "Yılbaşı Çorap Asma",
    subtitle: "Yayıncının hediyeleriyle çorap as",
    description:
      "İzleyicilerin oyları çorabı yukarı çeker. Ekrana yorum atan her izleyici için özel bir çorap asılır, hediyeler yeni süsleri açar.",
    category: "Sezonluk",
    coverUrl: "",
    accent: "#f87171",
    isFree: true,
    playerCount: 18_700,
    likeCount: 4_140,
    tags: ["Ücretsiz", "Sezonluk", "Hediye"],
    howToPlay: [
      "Sezonluk oyunu ücretsiz aç.",
      "Yoruma isim yazılır, çorap asılır.",
      "Beğeniler süs sayısını artırır.",
      "Hediye = VIP çorap animasyonu.",
    ],
  },
  {
    slug: "tiktok-yibasi-geri-sayim",
    title: "TikTok Yılbaşı Geri Sayım",
    subtitle: "Ücretsiz yılbaşı geri sayımı: karlı gece, süsler, ağaç",
    description:
      "Yayın ekranında dev bir geri sayım. Yorumlar halkayı doldurur, hediyeler havai fişek açar. Her yayında kalan süre otomatik yenilenir.",
    category: "Sezonluk",
    coverUrl: "",
    accent: "#60a5fa",
    isFree: true,
    playerCount: 16_900,
    likeCount: 3_870,
    tags: ["Ücretsiz", "Geri sayım", "Otomatik"],
    howToPlay: [
      "Geri sayım oyununu ücretsiz aç.",
      "Yorumlar sayaca eklenir.",
      "Hediyeler havai fişek tetikler.",
      "Son 10 saniyede tüm ekran efektleri açılır.",
    ],
  },
  {
    slug: "tiktoktan-ne-kadar-kazandim",
    title: "TikToktan Ne Kadar Kazandım?",
    subtitle: "Kazanç göstergesi: hediyeden jetona, jetondan TL'ye",
    description:
      "Hediye başına jetona, jetondan TL'ye dönüşen canlı kazanç sayacı. Yorumla eklenecek sinerji puanı, hediyelerle gerçek kazanç gösterimi.",
    category: "Araç",
    coverUrl: "",
    accent: "#fbbf24",
    isFree: true,
    playerCount: 14_200,
    likeCount: 2_950,
    tags: ["Ücretsiz", "Kazanç", "Hediye"],
    howToPlay: [
      "Oyunu ücretsiz kütüphanene ekle.",
      "Yayında hediyeleri kabul et.",
      "Jetondan TL'ye dönüşüm anında görünür.",
      "Yorum atan izleyicinin katkısı sayılır.",
    ],
  },
];

const STREAMER_SEED = [
  { handle: "cagridiyar", displayName: "Çağrı Diyar", gameTitle: "Vahşi Koşu", gameSlug: "turbo-yaris", viewers: 8_420, accent: "#ff4d6d" },
  { handle: "batrcinx6", displayName: "Batuhan", gameTitle: "Tiktoktan Ne Kadar Kazandım?", gameSlug: "tiktoktan-ne-kadar-kazandim", viewers: 5_140, accent: "#fbbf24" },
  { handle: "krotsv1", displayName: "Krots", gameTitle: "Tiktoktan Ne Kadar Kazandım?", gameSlug: "tiktoktan-ne-kadar-kazandim", viewers: 3_980, accent: "#f97316" },
  { handle: "iremtezgiden", displayName: "İrem Tezgiden", gameTitle: "Tiktoktan Ne Kadar Kazandım?", gameSlug: "tiktoktan-ne-kadar-kazandim", viewers: 3_210, accent: "#a78bfa" },
  { handle: "hasanharita", displayName: "Hasan", gameTitle: "Harita Fethi 2", gameSlug: "harita-fethi-2", viewers: 11_800, accent: "#60a5fa" },
  { handle: "ytfeardayi", displayName: "Fearday", gameTitle: "Harita Fethi 2", gameSlug: "harita-fethi-2", viewers: 9_760, accent: "#34d399" },
  { handle: "wtcanim", displayName: "Canım", gameTitle: "Tiktok Dilenci Simülasyonu", gameSlug: "tiktok-dilenci-simulatoru", viewers: 7_640, accent: "#22d3ee" },
  { handle: "gecevardiyasi", displayName: "Gece Vardiyası", gameTitle: "Sıra Gecesi", gameSlug: "kizlar-erkekler", viewers: 6_120, accent: "#f472b6" },
  { handle: "donan_adam", displayName: "Donan Adam", gameTitle: "Tiktoktan Ne Kadar Kazandım?", gameSlug: "tiktoktan-ne-kadar-kazandim", viewers: 4_380, accent: "#fb7185" },
  { handle: "m_chatkilinc", displayName: "M. Chatkılıç", gameTitle: "Sıra Gecesi", gameSlug: "kizlar-erkekler", viewers: 3_050, accent: "#facc15" },
  { handle: "mefta_game0", displayName: "Mefta", gameTitle: "Kale Kuşatması", gameSlug: "kaleler-kusatmasi", viewers: 2_870, accent: "#818cf8" },
  { handle: "niffo", displayName: "Niffo", gameTitle: "Buz Pistini Temizle", gameSlug: "renkli-mahalle", viewers: 2_240, accent: "#4ade80" },
];

/** Planlar için TRY ve USD fiyat satırları. Fiyatı olmayan para birimi NULL kalır (satın alınamaz). */
function priceRows(planId: string, plan: { priceCents: number; currency: string }) {
  return ["TRY", "USD"].map((currency) => ({
    planId,
    currency,
    amountCents: currency === plan.currency ? plan.priceCents : plan.priceCents === 0 ? 0 : null,
  }));
}

/**
 * Idempotent tohumlama (`npm run seed`). Advisory lock KULLANMAZ (Supabase pooler ile uyumsuz);
 * tüm eklemeler `on conflict do nothing`.
 *  - Plan/oyun kataloğu: her ortamda.
 *  - Demo kullanıcı, kuponlar, örnek yayıncı/olaylar: YALNIZCA SEED_DEMO=1 ve NODE_ENV !== production.
 */
export async function runSeed(): Promise<void> {
  const demo = process.env.SEED_DEMO === "1" && process.env.NODE_ENV !== "production";

  await db.insert(plans).values(PLAN_SEED).onConflictDoNothing({ target: plans.slug });
  const planRows = await db.select({ id: plans.id, slug: plans.slug }).from(plans);
  for (const seed of PLAN_SEED) {
    const row = planRows.find((p) => p.slug === seed.slug);
    if (row) await db.insert(planPrices).values(priceRows(row.id, seed)).onConflictDoNothing();
  }

  await db
    .insert(games)
    .values(
      GAME_SEED.map((game, index) => ({
        ...game,
        isFree: game.isFree ?? false,
        featured: game.featured ?? false,
        badge: game.badge ?? null,
        sortOrder: index,
      })),
    )
    .onConflictDoNothing({ target: games.slug });

  if (!demo) return;

  await db
    .insert(liveStreamers)
    .values(STREAMER_SEED.map((streamer, index) => ({ ...streamer, sortOrder: index })))
    .onConflictDoNothing({ target: liveStreamers.handle });

  await db
    .insert(coupons)
    .values([
      { code: "TIKTOK20", percentOff: 20, label: "TikTok yayıncısına %20 indirim" },
      { code: "YENIYIL30", percentOff: 30, label: "Yılbaşı kampanyası %30" },
    ])
    .onConflictDoNothing({ target: coupons.code });

  const demoEmail = DEMO_CREDENTIALS.email;
  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, demoEmail)).limit(1);
  let demoId = existing[0]?.id;
  if (!demoId) {
    const inserted = await db
      .insert(users)
      .values({
        email: demoEmail,
        emailCanonical: demoEmail,
        emailVerifiedAt: new Date(),
        name: "Demo Kullanıcı",
        passwordHash: hashPassword(DEMO_CREDENTIALS.password),
        tiktokUsername: "demoyayinci",
        referralCode: "DEMO77",
      })
      .returning({ id: users.id });
    demoId = inserted[0].id;
  }

  const hasSub = await db.select({ id: subscriptions.id }).from(subscriptions).where(eq(subscriptions.userId, demoId)).limit(1);
  if (hasSub.length === 0) {
    const endsAt = new Date(Date.now() + 5 * 86_400_000);
    await db.insert(subscriptions).values({
      userId: demoId,
      planSlug: "deneme",
      planName: "7 Gün Deneme",
      status: "trial",
      priceCents: 0,
      currency: "TRY",
      autoRenew: false,
      startsAt: new Date(Date.now() - 2 * 86_400_000),
      endsAt,
    });
    for (const game of GAME_SEED.slice(0, 6)) {
      const row = await db.select({ id: games.id }).from(games).where(eq(games.slug, game.slug)).limit(1);
      if (!row[0]) continue;
      await db
        .insert(libraryItems)
        .values({ userId: demoId, gameId: row[0].id, licenseKey: licenseKey(), source: game.isFree ? "trial" : "subscription", endsAt: game.isFree ? null : endsAt })
        .onConflictDoNothing();
    }
  }

  const eventCount = await db.select({ count: sql<number>`count(*)::int` }).from(liveEvents);
  if ((eventCount[0]?.count ?? 0) === 0) {
    await db.insert(liveEvents).values([
      { handle: "elif_k", gameTitle: "Harita Fethi 2", type: "gift", message: "Gül gönderdi" },
      { handle: "mert42", gameTitle: "Kaleler Kuşatması", type: "comment", message: "kale yıkıldı mı?" },
      { handle: "zeynep.a", gameTitle: "Kızlar Erkekler", type: "like", message: "120 beğeni" },
    ]);
  }
}

export { GAME_SEED, PLAN_SEED, STREAMER_SEED };
export const DEMO_CREDENTIALS = { email: "demo@tikbox.tr", password: "tikbox123" };
