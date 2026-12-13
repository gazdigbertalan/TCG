import { sql } from 'drizzle-orm';
import {
  boolean, char, date, doublePrecision, index, integer, jsonb, numeric, pgEnum, pgTable,
  primaryKey, smallint, text, timestamp, uniqueIndex, uuid, vector,
} from 'drizzle-orm/pg-core';

const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

// ───────────────────────── Catalog (game-agnostic) ─────────────────────────

export const game = pgTable('game', {
  id: text('id').primaryKey(), // 'pokemon', later 'mtg', 'onepiece'
  name: text('name').notNull(),
});

export const cardSet = pgTable('card_set', {
  id: id(),
  gameId: text('game_id').notNull().references(() => game.id),
  /** Stable key of the catalog source that owns this row, e.g. 'tcgdex:sv03.5' */
  catalogKey: text('catalog_key').notNull().unique(),
  code: text('code').notNull(), // source set id, e.g. 'sv03.5'
  name: text('name').notNull(),
  series: text('series'),
  /** Printed set code on cards, e.g. 'MEW' */
  ptcgoCode: text('ptcgo_code'),
  /** Printed denominator, e.g. 165 in "025/165" */
  officialCount: integer('official_count'),
  totalCount: integer('total_count'),
  releaseDate: date('release_date'),
  logoUrl: text('logo_url'),
  symbolUrl: text('symbol_url'),
  externalIds: jsonb('external_ids').$type<Record<string, string | number>>().notNull().default({}),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index('card_set_game_idx').on(t.gameId)]);

export const card = pgTable('card', {
  id: id(),
  gameId: text('game_id').notNull().references(() => game.id),
  setId: uuid('set_id').notNull().references(() => cardSet.id, { onDelete: 'cascade' }),
  /** e.g. 'tcgdex:sv03.5-025' */
  catalogKey: text('catalog_key').notNull().unique(),
  name: text('name').notNull(),
  /** lowercase, accents stripped ("pokémon" → "pokemon"); used for fuzzy search */
  nameNormalized: text('name_normalized').notNull(),
  /** As printed, e.g. '025', 'TG01', 'SWSH050' */
  number: text('number').notNull(),
  /** Leading zeros stripped, lowercase: '25', 'tg01' */
  numberNormalized: text('number_normalized').notNull(),
  rarity: text('rarity'),
  language: char('language', { length: 2 }).notNull().default('en'),
  category: text('category'), // Pokemon / Trainer / Energy
  illustrator: text('illustrator'),
  /** printed HP; ability and attack names (TCGdex): text the scanner reads off a card is matched against them */
  hp: integer('hp'),
  moves: text('moves').array(),
  /** energy types (TCGdex: Grass, Fire, Water, Lightning, Psychic, Fighting, Darkness, Metal, Fairy, Dragon, Colorless) */
  types: text('types').array(),
  /** { normal, holo, reverse, firstEdition } as reported by the catalog */
  variants: jsonb('variants').$type<Record<string, boolean>>(),
  imageUrl: text('image_url'),
  externalIds: jsonb('external_ids').$type<Record<string, string | number>>().notNull().default({}),
  /** When the per-card detail (rarity, variants, prices) was last fetched; null = never */
  enrichedAt: timestamp('enriched_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index('card_set_idx').on(t.setId),
  index('card_number_idx').on(t.numberNormalized),
  index('card_name_trgm_idx').using('gin', sql`${t.nameNormalized} gin_trgm_ops`),
  index('card_enriched_idx').on(t.enrichedAt),
]);

/** Sealed products we price; one row per set and kind. */
export const productKind = pgEnum('product_kind', ['booster_box', 'etb', 'booster_bundle', 'booster_pack']);

export const product = pgTable('product', {
  id: id(),
  gameId: text('game_id').notNull().references(() => game.id),
  setId: uuid('set_id').notNull().references(() => cardSet.id, { onDelete: 'cascade' }),
  kind: productKind('kind').notNull(),
  /** e.g. 'Prismatic Evolutions Elite Trainer Box' */
  name: text('name').notNull(),
  nameNormalized: text('name_normalized').notNull(),
  /** e.g. 'sealed:sv08.5:etb' */
  catalogKey: text('catalog_key').notNull().unique(),
  createdAt: createdAt(),
}, (t) => [
  index('product_set_idx').on(t.setId),
  index('product_name_trgm_idx').using('gin', sql`${t.nameNormalized} gin_trgm_ops`),
]);

// ───────────────────────── Marketplaces & listings ─────────────────────────

export const marketplace = pgTable('marketplace', {
  id: text('id').primaryKey(), // 'ebay_us', 'ebay_de', 'ebay_gb'
  name: text('name').notNull(),
  baseCurrency: char('base_currency', { length: 3 }).notNull(),
  country: char('country', { length: 2 }),
});

export const listingType = pgEnum('listing_type', ['fixed', 'auction', 'best_offer']);

export const listing = pgTable('listing', {
  id: id(),
  marketplaceId: text('marketplace_id').notNull().references(() => marketplace.id),
  externalId: text('external_id').notNull(),
  cardId: uuid('card_id').references(() => card.id, { onDelete: 'set null' }),
  /** Sealed product the listing is for (card_id is then null) */
  productId: uuid('product_id').references(() => product.id, { onDelete: 'set null' }),
  matchConfidence: doublePrecision('match_confidence'),
  title: text('title').notNull(),
  url: text('url').notNull(),
  imageUrl: text('image_url'),
  seller: text('seller'),
  sellerFeedbackPct: doublePrecision('seller_feedback_pct'),
  itemCountry: char('item_country', { length: 2 }),
  conditionRaw: text('condition_raw'),
  /** 'PSA' | 'BGS' | 'CGC' | 'SGC' | 'ACE' | ... ; null = raw/ungraded */
  grader: text('grader'),
  grade: numeric('grade', { precision: 3, scale: 1 }),
  certNo: text('cert_no'),
  /** 'raw' | 'PSA:10' | 'BGS:9.5' — denormalised for fast filtering & joins with reference_price */
  gradeKey: text('grade_key').notNull().default('raw'),
  gradeConfidence: doublePrecision('grade_confidence'),
  /** 'en' | 'ja' | 'de' | ... detected from the title */
  language: char('language', { length: 2 }).notNull().default('en'),
  /** Why the listing is not a single priceable card: 'lot' | 'sealed' | 'fake' | ... ; null = single card */
  exclusion: text('exclusion'),
  /** Generated demo data (no eBay keys configured) */
  demo: boolean('demo').notNull().default(false),
  /** Auction end time */
  endsAt: timestamp('ends_at', { withTimezone: true }),
  price: numeric('price', { precision: 12, scale: 2 }).notNull(),
  shipping: numeric('shipping', { precision: 12, scale: 2 }),
  currency: char('currency', { length: 3 }).notNull(),
  listingType: listingType('listing_type').notNull().default('fixed'),
  firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  rawPayload: jsonb('raw_payload'),
}, (t) => [
  uniqueIndex('listing_market_ext_uq').on(t.marketplaceId, t.externalId),
  index('listing_card_grade_idx').on(t.cardId, t.gradeKey),
  index('listing_product_idx').on(t.productId),
  index('listing_active_idx').on(t.endedAt),
]);

/** One row per (search query, marketplace): when it was last fetched. Drives caching and dedup. */
export const listingFetch = pgTable('listing_fetch', {
  queryHash: text('query_hash').notNull(),
  marketplaceId: text('marketplace_id').notNull().references(() => marketplace.id),
  query: text('query').notNull(),
  source: text('source').notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
  resultCount: integer('result_count').notNull().default(0),
  error: text('error'),
}, (t) => [primaryKey({ columns: [t.queryHash, t.marketplaceId] })]);

/** Marketplace API calls per hour and source: the daily eBay call limit is checked over the last 24 hours. */
export const apiUsage = pgTable('api_usage', {
  hour: timestamp('hour', { withTimezone: true }).notNull(),
  source: text('source').notNull(),
  calls: integer('calls').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.hour, t.source] })]);

export const listingPriceSnapshot = pgTable('listing_price_snapshot', {
  listingId: uuid('listing_id').notNull().references(() => listing.id, { onDelete: 'cascade' }),
  observedAt: timestamp('observed_at', { withTimezone: true }).notNull().defaultNow(),
  price: numeric('price', { precision: 12, scale: 2 }).notNull(),
  shipping: numeric('shipping', { precision: 12, scale: 2 }),
  currency: char('currency', { length: 3 }).notNull(),
}, (t) => [primaryKey({ columns: [t.listingId, t.observedAt] })]);

// ───────────────────────── Reference prices & history ─────────────────────────

export const referencePrice = pgTable('reference_price', {
  id: id(),
  cardId: uuid('card_id').notNull().references(() => card.id, { onDelete: 'cascade' }),
  /** Card variant the price is for: 'normal', 'holo', 'reverse', '1st-edition', ... */
  variant: text('variant').notNull().default('normal'),
  gradeKey: text('grade_key').notNull().default('raw'),
  /** 'cardmarket' | 'tcgplayer' | 'pricecharting' | 'own_asks' */
  source: text('source').notNull(),
  /** 'trend' | 'avg30' | 'market' | 'sold_median' | 'ask_median' | 'low' */
  priceType: text('price_type').notNull(),
  value: numeric('value', { precision: 12, scale: 2 }).notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  sampleSize: integer('sample_size'),
  asOfDate: date('as_of_date').notNull(),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('ref_price_uq').on(t.cardId, t.variant, t.gradeKey, t.source, t.priceType, t.asOfDate),
  index('ref_price_lookup_idx').on(t.cardId, t.gradeKey, t.asOfDate),
]);

export const priceDaily = pgTable('price_daily', {
  cardId: uuid('card_id').notNull().references(() => card.id, { onDelete: 'cascade' }),
  gradeKey: text('grade_key').notNull(),
  date: date('date').notNull(),
  /** market reference of the grade that day (Cardmarket trend for raw), EUR */
  refPriceEur: numeric('ref_price_eur', { precision: 12, scale: 2 }),
  /** cheapest / median buy-now ask incl. shipping, EUR */
  minAskEur: numeric('min_ask_eur', { precision: 12, scale: 2 }),
  medianAskEur: numeric('median_ask_eur', { precision: 12, scale: 2 }),
  activeListings: integer('active_listings').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.cardId, t.gradeKey, t.date] })]);

export const fxRate = pgTable('fx_rate', {
  date: date('date').notNull(),
  base: char('base', { length: 3 }).notNull(),
  quote: char('quote', { length: 3 }).notNull(),
  rate: numeric('rate', { precision: 18, scale: 8 }).notNull(),
}, (t) => [primaryKey({ columns: [t.date, t.base, t.quote] })]);

// ───────────────────────── Users, watchlist, notifications ─────────────────────────

export const plan = pgEnum('plan', ['free', 'pro', 'dealer']);

export const appUser = pgTable('app_user', {
  id: id(),
  /** Subject id from the auth provider (Clerk user id) */
  authSubject: text('auth_subject').notNull().unique(),
  email: text('email'),
  plan: plan('plan').notNull().default('free'),
  locale: text('locale').notNull().default('en'),
  displayCurrency: char('display_currency', { length: 3 }).notNull().default('EUR'),
  /** Country used for landed-cost (import VAT / customs) calculation */
  country: char('country', { length: 2 }).notNull().default('HU'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const watchKind = pgEnum('watch_kind', ['card', 'search']);

export const watch = pgTable('watch', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => appUser.id, { onDelete: 'cascade' }),
  kind: watchKind('kind').notNull(),
  cardId: uuid('card_id').references(() => card.id, { onDelete: 'cascade' }),
  /** { q, grader, minGrade, maxGrade, marketplaces[] } */
  query: jsonb('query').$type<Record<string, unknown>>().notNull(),
  /** Hash of the normalised query: identical watches share one marketplace call */
  queryHash: text('query_hash').notNull(),
  targetPrice: numeric('target_price', { precision: 12, scale: 2 }),
  targetCurrency: char('target_currency', { length: 3 }),
  dropPct: doublePrecision('drop_pct'),
  notifyUnderpriced: boolean('notify_underpriced').notNull().default(true),
  active: boolean('active').notNull().default(true),
  lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('watch_user_idx').on(t.userId), index('watch_hash_idx').on(t.queryHash)]);

/**
 * A listing far below the market price of its grade, found by any scan.
 * Premium users are told about every one of these, watched or not.
 */
export const hotDeal = pgTable('hot_deal', {
  id: id(),
  listingId: uuid('listing_id').notNull().unique().references(() => listing.id, { onDelete: 'cascade' }),
  cardId: uuid('card_id').notNull().references(() => card.id, { onDelete: 'cascade' }),
  gradeKey: text('grade_key').notNull(),
  /** -42 = 42 % under the reference */
  diffPct: doublePrecision('diff_pct').notNull(),
  /** item + shipping in EUR when found */
  totalEur: numeric('total_eur', { precision: 12, scale: 2 }).notNull(),
  referenceEur: numeric('reference_eur', { precision: 12, scale: 2 }).notNull(),
  referenceSource: text('reference_source').notNull(),
  createdAt: createdAt(),
}, (t) => [index('hot_deal_created_idx').on(t.createdAt)]);

/** When the alert scanner last looked at a card on the marketplaces. */
export const cardScan = pgTable('card_scan', {
  cardId: uuid('card_id').primaryKey().references(() => card.id, { onDelete: 'cascade' }),
  lastScannedAt: timestamp('last_scanned_at', { withTimezone: true }).notNull(),
});

export const alertEvent = pgTable('alert_event', {
  id: id(),
  watchId: uuid('watch_id').notNull().references(() => watch.id, { onDelete: 'cascade' }),
  listingId: uuid('listing_id').notNull().references(() => listing.id, { onDelete: 'cascade' }),
  /** 'target_price' | 'price_drop' | 'underpriced' */
  rule: text('rule').notNull(),
  payload: jsonb('payload'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('alert_once_uq').on(t.watchId, t.listingId, t.rule)]);

/** In-app notification centre (bell icon) */
export const notification = pgTable('notification', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => appUser.id, { onDelete: 'cascade' }),
  alertEventId: uuid('alert_event_id').references(() => alertEvent.id, { onDelete: 'set null' }),
  hotDealId: uuid('hot_deal_id').references(() => hotDeal.id, { onDelete: 'set null' }),
  /** 'watch' | 'hot_deal' */
  kind: text('kind').notNull().default('watch'),
  listingId: uuid('listing_id').references(() => listing.id, { onDelete: 'set null' }),
  cardId: uuid('card_id').references(() => card.id, { onDelete: 'set null' }),
  /** Snapshot for the app: price, grade, deal, image, url — the listing may be gone later */
  data: jsonb('data').$type<Record<string, unknown>>(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  deepLink: text('deep_link'),
  readAt: timestamp('read_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [
  index('notification_user_idx').on(t.userId, t.createdAt),
  uniqueIndex('notification_hot_deal_uq').on(t.userId, t.hotDealId),
]);

export const pushTokenKind = pgEnum('push_token_kind', ['expo']);

export const pushToken = pgTable('push_token', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => appUser.id, { onDelete: 'cascade' }),
  kind: pushTokenKind('kind').notNull().default('expo'),
  token: text('token').notNull().unique(),
  platform: text('platform'), // ios | android
  deviceLabel: text('device_label'),
  createdAt: createdAt(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
});

export const notificationPref = pgTable('notification_pref', {
  userId: uuid('user_id').primaryKey().references(() => appUser.id, { onDelete: 'cascade' }),
  pushEnabled: boolean('push_enabled').notNull().default(true),
  emailDigest: text('email_digest').notNull().default('off'), // off | daily
  quietHoursStart: smallint('quiet_hours_start'), // 0-23
  quietHoursEnd: smallint('quiet_hours_end'),
  timezone: text('timezone').notNull().default('Europe/Budapest'),
  maxPushPerHour: smallint('max_push_per_hour').notNull().default(10),
});

export const notificationLog = pgTable('notification_log', {
  id: id(),
  notificationId: uuid('notification_id').notNull().references(() => notification.id, { onDelete: 'cascade' }),
  channel: text('channel').notNull(), // push | email
  status: text('status').notNull(), // sent | failed | skipped_quiet_hours | rate_limited
  error: text('error'),
  sentAt: createdAt(),
}, (t) => [uniqueIndex('notification_once_uq').on(t.notificationId, t.channel)]);

// ───────────────────────── Collection ─────────────────────────

export const cardCondition = pgEnum('card_condition', ['nm', 'lp', 'played']);

/** Cards a user owns ("My collection"), one row per card + grade + condition. */
export const collectionItem = pgTable('collection_item', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => appUser.id, { onDelete: 'cascade' }),
  cardId: uuid('card_id').notNull().references(() => card.id, { onDelete: 'cascade' }),
  /** 'raw' or a slab grade like 'PSA:10' */
  gradeKey: text('grade_key').notNull().default('raw'),
  /** picked by the user for raw cards (never guessed from the photo); null for slabs */
  condition: cardCondition('condition'),
  quantity: integer('quantity').notNull().default(1),
  /** what the user paid per copy, optional */
  purchasePrice: numeric('purchase_price', { precision: 12, scale: 2 }),
  purchaseCurrency: char('purchase_currency', { length: 3 }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index('collection_user_idx').on(t.userId),
  uniqueIndex('collection_item_uq').on(t.userId, t.cardId, t.gradeKey, t.condition),
]);

/**
 * A user saying a listing is on the wrong card, printing or grade ("not this card"). What the matcher decided is
 * kept with the report, so the report can be checked later against newer rules. No seller data.
 */
export const matchReport = pgTable('match_report', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => appUser.id, { onDelete: 'cascade' }),
  listingId: uuid('listing_id').references(() => listing.id, { onDelete: 'set null' }),
  /** the card the listing was shown on */
  cardId: uuid('card_id').references(() => card.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  gradeKey: text('grade_key').notNull(),
  /** printing group shown ('', '1st-edition', 'reverse' …) */
  printing: text('printing').notNull().default(''),
  /** 'wrong_card' | 'wrong_printing' | 'wrong_grade' */
  reason: text('reason').notNull(),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('match_report_user_listing_uq').on(t.userId, t.listingId),
  index('match_report_created_idx').on(t.createdAt),
]);

/**
 * Image fingerprint of a card (CLIP embedding, L2-normalised) for the camera scanner. The card image itself is not
 * stored, only this vector. `model` names the embedding model, so a model change can re-embed.
 */
export const cardEmbedding = pgTable('card_embedding', {
  cardId: uuid('card_id').primaryKey().references(() => card.id, { onDelete: 'cascade' }),
  model: text('model').notNull(),
  v: vector('v', { dimensions: 512 }).notNull(),
  createdAt: createdAt(),
}, (t) => [
  index('card_embedding_v_idx').using('hnsw', t.v.op('vector_cosine_ops')),
]);

/**
 * Card picture embeddings of the finer CLIP model (ViT-B/16): it tells small, glary cards apart better (binder
 * pages). Its own table and index, so a search never mixes the two models' vectors.
 */
export const cardEmbeddingB16 = pgTable('card_embedding_b16', {
  cardId: uuid('card_id').primaryKey().references(() => card.id, { onDelete: 'cascade' }),
  v: vector('v', { dimensions: 512 }).notNull(),
  createdAt: createdAt(),
}, (t) => [
  index('card_embedding_b16_v_idx').using('hnsw', t.v.op('vector_cosine_ops')),
]);

// ───────────────────────── Scanner diagnostics ─────────────────────────

/**
 * A picture a tester sent from the app's hidden test mode, kept 7 days so a wrong recognition can be looked at
 * with exactly the picture the phone sent. Never stored outside test mode.
 */
export const scanDebug = pgTable('scan_debug', {
  id: id(),
  /** the JPEG as sent, base64 */
  image: text('image').notNull(),
  createdAt: createdAt(),
});

// ───────────────────────── Marketing ─────────────────────────

export const waitlist = pgTable('waitlist', {
  id: id(),
  email: text('email').notNull().unique(),
  /** Which pricing option the visitor clicked (pricing test) */
  planInterest: text('plan_interest'),
  country: char('country', { length: 2 }),
  source: text('source'),
  createdAt: createdAt(),
});
