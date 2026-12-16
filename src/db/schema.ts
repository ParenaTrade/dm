import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/* ------------------------------------------------------------------ */
/* Kullanıcılar & oturumlar                                            */
/* ------------------------------------------------------------------ */

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    tiktokUsername: text("tiktok_username"),
    role: text("role").notNull().default("user"),
    referralCode: text("referral_code").notNull(),
    referredBy: text("referred_by"),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    /** Gmail "." ve "+etiket" farklarını yok sayan kanonik e-posta (deneme istismarına karşı) */
    emailCanonical: text("email_canonical"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("users_email_canonical_idx").on(table.emailCanonical),
    uniqueIndex("users_email_unique").on(table.email),
    uniqueIndex("users_referral_unique").on(table.referralCode),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    token: text("token").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("sessions_user_idx").on(table.userId)],
);

/* ------------------------------------------------------------------ */
/* Abonelik planları                                                   */
/* ------------------------------------------------------------------ */

export const plans = pgTable(
  "plans",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    kind: text("kind").notNull().default("full"), // full | single | agency | widget
    tagline: text("tagline").notNull().default(""),
    priceCents: integer("price_cents").notNull().default(0),
    currency: text("currency").notNull().default("USD"),
    interval: text("interval").notNull().default("month"), // month | once | year
    durationDays: integer("duration_days").notNull().default(30),
    features: jsonb("features").$type<string[]>().notNull().default([]),
    highlighted: boolean("highlighted").notNull().default(false),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [uniqueIndex("plans_slug_unique").on(table.slug)],
);

/* ------------------------------------------------------------------ */
/* Oyun kataloğu                                                       */
/* ------------------------------------------------------------------ */

export const games = pgTable(
  "games",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    subtitle: text("subtitle").notNull().default(""),
    description: text("description").notNull().default(""),
    category: text("category").notNull().default("Arcade"),
    coverUrl: text("cover_url").notNull().default(""),
    accent: text("accent").notNull().default("#ff3d68"),
    badge: text("badge"),
    isFree: boolean("is_free").notNull().default(false),
    isPublished: boolean("is_published").notNull().default(true),
    featured: boolean("featured").notNull().default(false),
    playerCount: integer("player_count").notNull().default(0),
    likeCount: integer("like_count").notNull().default(0),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    howToPlay: jsonb("how_to_play").$type<string[]>().notNull().default([]),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("games_slug_unique").on(table.slug)],
);

/* ------------------------------------------------------------------ */
/* Abonelikler, ödemeler, lisanslar                                    */
/* ------------------------------------------------------------------ */

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    planId: uuid("plan_id").references(() => plans.id, { onDelete: "set null" }),
    planSlug: text("plan_slug").notNull(),
    planName: text("plan_name").notNull(),
    status: text("status").notNull().default("active"), // active | trial | canceled | expired
    priceCents: integer("price_cents").notNull().default(0),
    currency: text("currency").notNull().default("USD"),
    autoRenew: boolean("auto_renew").notNull().default(true),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull().defaultNow(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("subscriptions_user_idx").on(table.userId)],
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subscriptionId: uuid("subscription_id").references(() => subscriptions.id, {
      onDelete: "set null",
    }),
    amountCents: integer("amount_cents").notNull().default(0),
    currency: text("currency").notNull().default("USD"),
    provider: text("provider").notNull().default("simulated"),
    status: text("status").notNull().default("paid"),
    reference: text("reference").notNull(),
    couponCode: text("coupon_code"),
    orderId: uuid("order_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("payments_reference_unique").on(table.reference),
    uniqueIndex("payments_order_unique").on(table.orderId),
    index("payments_user_idx").on(table.userId),
  ],
);

export const libraryItems = pgTable(
  "library_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    licenseKey: text("license_key").notNull(),
    source: text("source").notNull().default("subscription"), // subscription | single | trial | admin
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull().defaultNow(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("library_user_game_unique").on(table.userId, table.gameId),
    uniqueIndex("library_license_unique").on(table.licenseKey),
  ],
);

/* ------------------------------------------------------------------ */
/* Oyun oturumları (TikBox altyapısı): lisans başına yayın bağlantısı  */
/* ------------------------------------------------------------------ */

/** Aboneye özel oyun oturumu; `token` yayın bağlantısını (/live/<token>) belirler. */
export const gameSessions = pgTable(
  "game_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    libraryItemId: uuid("library_item_id")
      .notNull()
      .references(() => libraryItems.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    label: text("label").notNull().default("Oturum 1"),
    token: text("token").notNull(),
    status: text("status").notNull().default("stopped"), // running | stopped
    startedAt: timestamp("started_at", { withTimezone: true }),
    stoppedAt: timestamp("stopped_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("game_sessions_token_unique").on(table.token),
    index("game_sessions_user_idx").on(table.userId),
    index("game_sessions_item_idx").on(table.libraryItemId),
  ],
);

/* ------------------------------------------------------------------ */
/* Canlı yayıncılar & canlı etkinlik akışı                             */
/* ------------------------------------------------------------------ */

export const liveStreamers = pgTable(
  "live_streamers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    handle: text("handle").notNull(),
    displayName: text("display_name").notNull().default(""),
    gameTitle: text("game_title").notNull().default(""),
    gameSlug: text("game_slug"),
    avatarUrl: text("avatar_url"),
    viewers: integer("viewers").notNull().default(0),
    viewersUpdatedAt: timestamp("viewers_updated_at", { withTimezone: true }),
    isLive: boolean("is_live").notNull().default(true),
    accent: text("accent").notNull().default("#ff3d68"),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [uniqueIndex("streamers_handle_unique").on(table.handle)],
);

export const liveFeedStatus = pgTable("live_feed_status", {
  id: text("id").primaryKey(),
  lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  lastError: text("last_error"),
});

export const liveEvents = pgTable(
  "live_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    handle: text("handle").notNull(),
    gameTitle: text("game_title").notNull().default(""),
    type: text("type").notNull().default("comment"), // comment | like | gift | follow | join
    message: text("message").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("live_events_created_idx").on(table.createdAt)],
);

/* ------------------------------------------------------------------ */
/* Yayıncı etkileşim sayaçları (ana sayfa: beğeni / yorum / yeni takipçi) */
/* ------------------------------------------------------------------ */

/** Toplamlar. Satır yoksa = henüz doğrulanmış veri yok (arayüz "—" gösterir, örnek değer UYDURULMAZ). */
export const engagementStats = pgTable("engagement_stats", {
  metric: text("metric").primaryKey(), // likes | comments | followers
  total: bigint("total", { mode: "number" }).notNull().default(0),
  source: text("source"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Gelen her veri paketi bir kez işlenir (batch_id tekrarı toplamı iki kez artırmaz). */
export const engagementBatches = pgTable("engagement_batches", {
  batchId: text("batch_id").primaryKey(),
  source: text("source").notNull(),
  likes: bigint("likes", { mode: "number" }).notNull().default(0),
  comments: bigint("comments", { mode: "number" }).notNull().default(0),
  followers: bigint("followers", { mode: "number" }).notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ------------------------------------------------------------------ */
/* Destek / iletişim                                                   */
/* ------------------------------------------------------------------ */

export const supportTickets = pgTable("support_tickets", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  topic: text("topic").notNull().default("Genel"),
  message: text("message").notNull(),
  status: text("status").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const coupons = pgTable("coupons", {
  code: text("code").primaryKey(),
  percentOff: integer("percent_off").notNull().default(20),
  active: boolean("active").notNull().default(true),
  label: text("label").notNull().default(""),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  maxRedemptions: integer("max_redemptions"),
  redeemedCount: integer("redeemed_count").notNull().default(0),
  perUserLimit: integer("per_user_limit").notNull().default(1),
  planSlugs: text("plan_slugs").array(),
});

/* ------------------------------------------------------------------ */
/* E-posta doğrulama / şifre sıfırlama                                 */
/* ------------------------------------------------------------------ */

export const emailTokens = pgTable(
  "email_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: text("purpose").notNull(), // verify_email | reset_password | change_email
    tokenHash: text("token_hash").notNull(),
    newEmail: text("new_email"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("email_tokens_hash_unique").on(table.tokenHash),
    index("email_tokens_user_idx").on(table.userId),
  ],
);

/* ------------------------------------------------------------------ */
/* Fiyatlar, siparişler, ödeme olayları                                */
/* ------------------------------------------------------------------ */

export const planPrices = pgTable(
  "plan_prices",
  {
    planId: uuid("plan_id")
      .notNull()
      .references(() => plans.id, { onDelete: "cascade" }),
    currency: text("currency").notNull(), // TRY | USD
    /** null = bu para biriminde fiyat henüz belirlenmedi, satın alınamaz */
    amountCents: integer("amount_cents"),
  },
  (table) => [primaryKey({ columns: [table.planId, table.currency] })],
);

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderNo: text("order_no").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    planId: uuid("plan_id").references(() => plans.id, { onDelete: "set null" }),
    planSlug: text("plan_slug").notNull(),
    gameId: uuid("game_id").references(() => games.id, { onDelete: "set null" }),
    provider: text("provider").notNull(), // paytr | stripe | bank | crypto | simulated | free
    currency: text("currency").notNull(),
    subtotalCents: integer("subtotal_cents").notNull(),
    discountCents: integer("discount_cents").notNull().default(0),
    amountCents: integer("amount_cents").notNull(),
    couponCode: text("coupon_code"),
    status: text("status").notNull().default("pending"),
    providerRef: text("provider_ref"),
    providerPaymentRef: text("provider_payment_ref"),
    /** Havale/kripto "ödemeyi yaptım" bildirimi */
    notice: jsonb("notice").$type<Record<string, unknown>>(),
    txid: text("txid"),
    flag: text("flag"),
    reviewNote: text("review_note"),
    reviewedBy: uuid("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("orders_order_no_unique").on(table.orderNo),
    uniqueIndex("orders_txid_unique").on(table.txid),
    index("orders_user_idx").on(table.userId),
    index("orders_status_idx").on(table.status),
  ],
);

export const paymentEvents = pgTable(
  "payment_events",
  {
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    processedAt: timestamp("processed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.provider, table.eventId] })],
);

export const couponRedemptions = pgTable(
  "coupon_redemptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    couponCode: text("coupon_code").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("coupon_redemptions_order_unique").on(table.orderId),
    index("coupon_redemptions_user_idx").on(table.userId, table.couponCode),
  ],
);

export const bankAccounts = pgTable("bank_accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  bankName: text("bank_name").notNull(),
  accountHolder: text("account_holder").notNull(),
  iban: text("iban").notNull(),
  currency: text("currency").notNull().default("TRY"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const cryptoWallets = pgTable("crypto_wallets", {
  id: uuid("id").defaultRandom().primaryKey(),
  network: text("network").notNull(), // TRC20 | ERC20 | BEP20 ...
  asset: text("asset").notNull(), // USDT | USDC
  address: text("address").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull().defaultNow(),
});

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorId: uuid("actor_id"),
    action: text("action").notNull(),
    entity: text("entity").notNull().default(""),
    entityId: text("entity_id"),
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
    ip: text("ip"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("audit_logs_created_idx").on(table.createdAt)],
);

export const referralRewards = pgTable(
  "referral_rewards",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    inviteeId: uuid("invitee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    inviterId: uuid("inviter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    days: integer("days").notNull().default(7),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("referral_rewards_invitee_unique").on(table.inviteeId),
    index("referral_rewards_inviter_idx").on(table.inviterId),
  ],
);

export type User = typeof users.$inferSelect;
export type Plan = typeof plans.$inferSelect;
export type Game = typeof games.$inferSelect;
export type Subscription = typeof subscriptions.$inferSelect;
export type Payment = typeof payments.$inferSelect;
export type LibraryItem = typeof libraryItems.$inferSelect;
export type GameSession = typeof gameSessions.$inferSelect;
export type LiveStreamer = typeof liveStreamers.$inferSelect;
export type LiveEvent = typeof liveEvents.$inferSelect;
export type SupportTicket = typeof supportTickets.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type EmailToken = typeof emailTokens.$inferSelect;
export type BankAccount = typeof bankAccounts.$inferSelect;
export type CryptoWallet = typeof cryptoWallets.$inferSelect;
export type Coupon = typeof coupons.$inferSelect;
