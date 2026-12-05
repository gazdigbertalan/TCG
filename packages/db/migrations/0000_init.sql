CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE TYPE "public"."listing_type" AS ENUM('fixed', 'auction', 'best_offer');--> statement-breakpoint
CREATE TYPE "public"."plan" AS ENUM('free', 'pro', 'dealer');--> statement-breakpoint
CREATE TYPE "public"."push_token_kind" AS ENUM('expo');--> statement-breakpoint
CREATE TYPE "public"."watch_kind" AS ENUM('card', 'search');--> statement-breakpoint
CREATE TABLE "alert_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"watch_id" uuid NOT NULL,
	"listing_id" uuid NOT NULL,
	"rule" text NOT NULL,
	"payload" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_user" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auth_subject" text NOT NULL,
	"email" text,
	"plan" "plan" DEFAULT 'free' NOT NULL,
	"locale" text DEFAULT 'en' NOT NULL,
	"display_currency" char(3) DEFAULT 'EUR' NOT NULL,
	"country" char(2) DEFAULT 'HU' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_user_auth_subject_unique" UNIQUE("auth_subject")
);
--> statement-breakpoint
CREATE TABLE "card" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" text NOT NULL,
	"set_id" uuid NOT NULL,
	"catalog_key" text NOT NULL,
	"name" text NOT NULL,
	"name_normalized" text NOT NULL,
	"number" text NOT NULL,
	"number_normalized" text NOT NULL,
	"rarity" text,
	"language" char(2) DEFAULT 'en' NOT NULL,
	"category" text,
	"illustrator" text,
	"variants" jsonb,
	"image_url" text,
	"external_ids" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"enriched_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_catalog_key_unique" UNIQUE("catalog_key")
);
--> statement-breakpoint
CREATE TABLE "card_set" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" text NOT NULL,
	"catalog_key" text NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"series" text,
	"ptcgo_code" text,
	"official_count" integer,
	"total_count" integer,
	"release_date" date,
	"logo_url" text,
	"symbol_url" text,
	"external_ids" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_set_catalog_key_unique" UNIQUE("catalog_key")
);
--> statement-breakpoint
CREATE TABLE "fx_rate" (
	"date" date NOT NULL,
	"base" char(3) NOT NULL,
	"quote" char(3) NOT NULL,
	"rate" numeric(18, 8) NOT NULL,
	CONSTRAINT "fx_rate_date_base_quote_pk" PRIMARY KEY("date","base","quote")
);
--> statement-breakpoint
CREATE TABLE "game" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "listing" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"marketplace_id" text NOT NULL,
	"external_id" text NOT NULL,
	"card_id" uuid,
	"match_confidence" double precision,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"image_url" text,
	"seller" text,
	"seller_feedback_pct" double precision,
	"item_country" char(2),
	"condition_raw" text,
	"grader" text,
	"grade" numeric(3, 1),
	"cert_no" text,
	"grade_key" text DEFAULT 'raw' NOT NULL,
	"grade_confidence" double precision,
	"price" numeric(12, 2) NOT NULL,
	"shipping" numeric(12, 2),
	"currency" char(3) NOT NULL,
	"listing_type" "listing_type" DEFAULT 'fixed' NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"raw_payload" jsonb
);
--> statement-breakpoint
CREATE TABLE "listing_price_snapshot" (
	"listing_id" uuid NOT NULL,
	"observed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"price" numeric(12, 2) NOT NULL,
	"shipping" numeric(12, 2),
	"currency" char(3) NOT NULL,
	CONSTRAINT "listing_price_snapshot_listing_id_observed_at_pk" PRIMARY KEY("listing_id","observed_at")
);
--> statement-breakpoint
CREATE TABLE "marketplace" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"base_currency" char(3) NOT NULL,
	"country" char(2)
);
--> statement-breakpoint
CREATE TABLE "notification" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"alert_event_id" uuid,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"deep_link" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"notification_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"status" text NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_pref" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"push_enabled" boolean DEFAULT true NOT NULL,
	"email_digest" text DEFAULT 'off' NOT NULL,
	"quiet_hours_start" smallint,
	"quiet_hours_end" smallint,
	"timezone" text DEFAULT 'Europe/Budapest' NOT NULL,
	"max_push_per_hour" smallint DEFAULT 10 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "price_daily" (
	"card_id" uuid NOT NULL,
	"grade_key" text NOT NULL,
	"date" date NOT NULL,
	"ref_price_usd" numeric(12, 2),
	"min_ask_usd" numeric(12, 2),
	"median_ask_usd" numeric(12, 2),
	"active_listings" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "price_daily_card_id_grade_key_date_pk" PRIMARY KEY("card_id","grade_key","date")
);
--> statement-breakpoint
CREATE TABLE "push_token" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "push_token_kind" DEFAULT 'expo' NOT NULL,
	"token" text NOT NULL,
	"platform" text,
	"device_label" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "push_token_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "reference_price" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"card_id" uuid NOT NULL,
	"variant" text DEFAULT 'normal' NOT NULL,
	"grade_key" text DEFAULT 'raw' NOT NULL,
	"source" text NOT NULL,
	"price_type" text NOT NULL,
	"value" numeric(12, 2) NOT NULL,
	"currency" char(3) NOT NULL,
	"sample_size" integer,
	"as_of_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "waitlist" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"plan_interest" text,
	"country" char(2),
	"source" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "waitlist_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "watch" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "watch_kind" NOT NULL,
	"card_id" uuid,
	"query" jsonb NOT NULL,
	"query_hash" text NOT NULL,
	"target_price" numeric(12, 2),
	"target_currency" char(3),
	"drop_pct" double precision,
	"notify_underpriced" boolean DEFAULT true NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"last_checked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "alert_event" ADD CONSTRAINT "alert_event_watch_id_watch_id_fk" FOREIGN KEY ("watch_id") REFERENCES "public"."watch"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_event" ADD CONSTRAINT "alert_event_listing_id_listing_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listing"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card" ADD CONSTRAINT "card_game_id_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."game"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card" ADD CONSTRAINT "card_set_id_card_set_id_fk" FOREIGN KEY ("set_id") REFERENCES "public"."card_set"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_set" ADD CONSTRAINT "card_set_game_id_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."game"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing" ADD CONSTRAINT "listing_marketplace_id_marketplace_id_fk" FOREIGN KEY ("marketplace_id") REFERENCES "public"."marketplace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing" ADD CONSTRAINT "listing_card_id_card_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."card"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_price_snapshot" ADD CONSTRAINT "listing_price_snapshot_listing_id_listing_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listing"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_alert_event_id_alert_event_id_fk" FOREIGN KEY ("alert_event_id") REFERENCES "public"."alert_event"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_log" ADD CONSTRAINT "notification_log_notification_id_notification_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notification"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_pref" ADD CONSTRAINT "notification_pref_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_daily" ADD CONSTRAINT "price_daily_card_id_card_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."card"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_token" ADD CONSTRAINT "push_token_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reference_price" ADD CONSTRAINT "reference_price_card_id_card_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."card"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watch" ADD CONSTRAINT "watch_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watch" ADD CONSTRAINT "watch_card_id_card_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."card"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "alert_once_uq" ON "alert_event" USING btree ("watch_id","listing_id","rule");--> statement-breakpoint
CREATE INDEX "card_set_idx" ON "card" USING btree ("set_id");--> statement-breakpoint
CREATE INDEX "card_number_idx" ON "card" USING btree ("number_normalized");--> statement-breakpoint
CREATE INDEX "card_name_trgm_idx" ON "card" USING gin ("name_normalized" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "card_enriched_idx" ON "card" USING btree ("enriched_at");--> statement-breakpoint
CREATE INDEX "card_set_game_idx" ON "card_set" USING btree ("game_id");--> statement-breakpoint
CREATE UNIQUE INDEX "listing_market_ext_uq" ON "listing" USING btree ("marketplace_id","external_id");--> statement-breakpoint
CREATE INDEX "listing_card_grade_idx" ON "listing" USING btree ("card_id","grade_key");--> statement-breakpoint
CREATE INDEX "listing_active_idx" ON "listing" USING btree ("ended_at");--> statement-breakpoint
CREATE INDEX "notification_user_idx" ON "notification" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "notification_once_uq" ON "notification_log" USING btree ("notification_id","channel");--> statement-breakpoint
CREATE UNIQUE INDEX "ref_price_uq" ON "reference_price" USING btree ("card_id","variant","grade_key","source","price_type","as_of_date");--> statement-breakpoint
CREATE INDEX "ref_price_lookup_idx" ON "reference_price" USING btree ("card_id","grade_key","as_of_date");--> statement-breakpoint
CREATE INDEX "watch_user_idx" ON "watch" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "watch_hash_idx" ON "watch" USING btree ("query_hash");