import { and, desc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  games,
  libraryItems,
  payments,
  plans,
  subscriptions,
  users,
  type Game,
  type Plan,
  type Subscription,
  type User,
} from "@/db/schema";
import { licenseKey } from "@/lib/password";

export type ActiveSubscription = Subscription;
/** Drizzle işlem (transaction) bağlamı */
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Runner = typeof db | Tx;

const DAY = 86_400_000;

export async function getPlans(): Promise<Plan[]> {
  return db.select().from(plans).where(eq(plans.active, true)).orderBy(plans.sortOrder);
}

export async function getPlan(slug: string): Promise<Plan | null> {
  const rows = await db.select().from(plans).where(eq(plans.slug, slug)).limit(1);
  return rows[0] ?? null;
}

export async function getGames(options?: { includeUnpublished?: boolean }): Promise<Game[]> {
  const query = db.select().from(games);
  return options?.includeUnpublished
    ? query.orderBy(games.sortOrder)
    : query.where(eq(games.isPublished, true)).orderBy(games.sortOrder);
}

export async function getGameBySlug(slug: string): Promise<Game | null> {
  const rows = await db.select().from(games).where(eq(games.slug, slug)).limit(1);
  return rows[0] ?? null;
}

/** Yüksek öncelik = daha geniş yetki */
const PLAN_RANK: Record<string, number> = { ajans: 50, "tam-erisim": 40, deneme: 30, "tek-oyun": 20, "maxi-widget": 10 };
export const planRank = (slug: string) => PLAN_RANK[slug] ?? 0;

/**
 * Şu an geçerli abonelik. Bitiş tarihine göre karar verir (cron'a bağlı değil).
 * "Dönem sonunda iptal" (cancelAtPeriodEnd) olan abonelik bitişe kadar geçerlidir.
 * Birden fazla geçerli abonelik varsa en yüksek yetkili olan döner.
 */
export async function getActiveSubscription(userId: string, runner: Runner = db): Promise<ActiveSubscription | null> {
  const now = new Date();
  const rows = await runner
    .select()
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.userId, userId),
        inArray(subscriptions.status, ["active", "trial"]),
        gt(subscriptions.endsAt, now),
        lte(subscriptions.startsAt, now),
      ),
    )
    .orderBy(desc(subscriptions.endsAt));
  if (rows.length === 0) return null;
  return rows.sort((a, b) => planRank(b.planSlug) - planRank(a.planSlug) || b.endsAt.getTime() - a.endsAt.getTime())[0];
}

export async function getSubscriptions(userId: string): Promise<Subscription[]> {
  return db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).orderBy(desc(subscriptions.createdAt));
}

export async function getLibrary(userId: string) {
  return db
    .select({ item: libraryItems, game: games })
    .from(libraryItems)
    .innerJoin(games, eq(games.id, libraryItems.gameId))
    .where(eq(libraryItems.userId, userId))
    .orderBy(desc(libraryItems.createdAt));
}

/** Lisans şu an geçerli mi? Ücretsiz oyunlar süresizdir; diğerleri bitiş tarihine bağlıdır. */
export function isLicenseActive(item: { endsAt: Date | null }, game: { isFree: boolean }, now = new Date()): boolean {
  if (game.isFree) return true;
  return item.endsAt !== null && item.endsAt.getTime() > now.getTime();
}

export async function getPayments(userId: string) {
  return db.select().from(payments).where(eq(payments.userId, userId)).orderBy(desc(payments.createdAt));
}

export function hasFullAccess(subscription: Subscription | null): boolean {
  if (!subscription) return false;
  return ["tam-erisim", "ajans", "deneme"].includes(subscription.planSlug);
}

/**
 * Kütüphaneye elle oyun ekleme. Ücretsiz oyun herkese; ücretli oyun yalnızca
 * tam erişimli (tam-erisim/ajans/deneme) geçerli abonelikle. Tek Oyun planı başka ücretli oyun ekleyemez.
 */
export async function addGameToLibrary(userId: string, game: Pick<Game, "id" | "isFree">, source = "manual") {
  const existing = await db
    .select({ id: libraryItems.id })
    .from(libraryItems)
    .where(and(eq(libraryItems.userId, userId), eq(libraryItems.gameId, game.id)))
    .limit(1);
  if (existing[0]) return { added: false as const };

  let endsAt: Date | null = null;
  if (!game.isFree) {
    const sub = await getActiveSubscription(userId);
    if (!hasFullAccess(sub)) return { added: false as const, denied: true as const };
    endsAt = sub!.endsAt;
  }
  await db.insert(libraryItems).values({ userId, gameId: game.id, licenseKey: licenseKey(), source, endsAt });
  return { added: true as const };
}

export async function removeGameFromLibrary(userId: string, gameId: string) {
  await db.delete(libraryItems).where(and(eq(libraryItems.userId, userId), eq(libraryItems.gameId, gameId)));
}

export function planDurationDays(plan: Pick<Plan, "interval" | "durationDays">): number {
  return plan.interval === "year" ? 365 : plan.durationDays;
}

/**
 * Plan türüne göre oyun lisanslarını verir / uzatır.
 *  - full / agency: yayındaki tüm oyunlar (ücretsizler süresiz, ücretliler abonelik bitişine kadar)
 *  - single: yalnızca seçilen oyun
 *  - widget: oyun lisansı vermez
 */
export async function grantLibrary(
  tx: Runner,
  input: { userId: string; plan: Pick<Plan, "kind" | "slug">; endsAt: Date; gameId?: string | null; durationDays: number },
) {
  const { userId, plan, endsAt, gameId } = input;
  if (plan.kind === "widget") return;

  if (plan.kind === "single") {
    if (!gameId) return;
    const existing = await tx
      .select()
      .from(libraryItems)
      .where(and(eq(libraryItems.userId, userId), eq(libraryItems.gameId, gameId)))
      .limit(1);
    if (existing[0]) {
      const base = Math.max(existing[0].endsAt?.getTime() ?? 0, Date.now());
      await tx
        .update(libraryItems)
        .set({ endsAt: new Date(base + input.durationDays * DAY), source: "single" })
        .where(eq(libraryItems.id, existing[0].id));
    } else {
      await tx.insert(libraryItems).values({ userId, gameId, licenseKey: licenseKey(), source: "single", endsAt });
    }
    return;
  }

  const published = await tx.select().from(games).where(eq(games.isPublished, true));
  const source = plan.slug === "deneme" ? "trial" : "subscription";
  for (const game of published) {
    await tx
      .insert(libraryItems)
      .values({ userId, gameId: game.id, licenseKey: licenseKey(), source, endsAt: game.isFree ? null : endsAt })
      .onConflictDoUpdate({
        target: [libraryItems.userId, libraryItems.gameId],
        set: { endsAt: game.isFree ? null : endsAt },
        // tek-oyun lisansı olan ve tam erişim alınca süresi uzayan kayıtlar da güncellenir
      });
  }
}

/** Geçerli (deneme olmayan öncelikli) aboneliği N gün uzatır; abonelik yoksa false döner. */
export async function extendActiveSubscription(tx: Runner, userId: string, days: number): Promise<boolean> {
  const sub = await getActiveSubscription(userId, tx);
  if (!sub) return false;
  const endsAt = new Date(sub.endsAt.getTime() + days * DAY);
  await tx.update(subscriptions).set({ endsAt }).where(eq(subscriptions.id, sub.id));
  await tx
    .update(libraryItems)
    .set({ endsAt: sql`${libraryItems.endsAt} + make_interval(days => ${days})` })
    .where(
      and(
        eq(libraryItems.userId, userId),
        inArray(libraryItems.source, ["subscription", "trial", "manual"]),
        gt(libraryItems.endsAt, new Date()),
      ),
    );
  return true;
}

export type TrialCheck = { ok: true } | { ok: false; reason: string };

/** Deneme: ömür boyu tek (kullanıcı + kanonik e-posta), doğrulanmış e-posta, ücretli abonelik yokken. */
export async function trialEligibility(user: User): Promise<TrialCheck> {
  const own = await db
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, user.id), eq(subscriptions.planSlug, "deneme")))
    .limit(1);
  if (own[0]) return { ok: false, reason: "7 günlük denemeyi daha önce kullandın." };

  if (user.emailCanonical) {
    const alias = await db
      .select({ id: subscriptions.id })
      .from(subscriptions)
      .innerJoin(users, eq(users.id, subscriptions.userId))
      .where(and(eq(users.emailCanonical, user.emailCanonical), eq(subscriptions.planSlug, "deneme")))
      .limit(1);
    if (alias[0]) return { ok: false, reason: "Bu e-posta adresiyle deneme daha önce kullanılmış." };
  }

  const sub = await getActiveSubscription(user.id);
  if (sub && sub.planSlug !== "deneme") return { ok: false, reason: "Aktif bir aboneliğin varken deneme başlatılamaz." };
  return { ok: true };
}

export async function startTrial(user: User) {
  const plan = await getPlan("deneme");
  if (!plan) throw new Error("Deneme planı bulunamadı");
  const days = planDurationDays(plan);
  const startsAt = new Date();
  const endsAt = new Date(startsAt.getTime() + days * DAY);

  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(subscriptions)
      .values({
        userId: user.id,
        planId: plan.id,
        planSlug: plan.slug,
        planName: plan.name,
        status: "trial",
        priceCents: 0,
        currency: plan.currency,
        autoRenew: false,
        startsAt,
        endsAt,
      })
      .returning();
    await grantLibrary(tx, { userId: user.id, plan, endsAt, durationDays: days });
    return inserted[0];
  });
}

export async function getSiteStats() {
  const [gameCount] = await db.select({ count: sql<number>`count(*)::int` }).from(games).where(eq(games.isPublished, true));
  const [memberCount] = await db.select({ count: sql<number>`count(*)::int` }).from(users);
  const [subscriptionCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(subscriptions)
    .where(and(inArray(subscriptions.status, ["active"]), gt(subscriptions.endsAt, new Date())));
  const [revenue] = await db
    .select({ total: sql<number>`coalesce(sum(amount_cents), 0)::int` })
    .from(payments)
    .where(eq(payments.status, "paid"));

  return {
    games: gameCount?.count ?? 0,
    // Gerçek sayı; uydurma alt sınır yok.
    members: memberCount?.count ?? 0,
    subscriptions: subscriptionCount?.count ?? 0,
    revenueCents: revenue?.total ?? 0,
  };
}
