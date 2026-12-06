-- eBay seller usernames are eBay user data: keep only a one-way key (same as sellerKey() in services)
UPDATE "listing" SET "seller" = 'h:' || left(encode(sha256(convert_to(lower("seller"), 'UTF8')), 'hex'), 16)
  WHERE "seller" IS NOT NULL AND "seller" NOT LIKE 'h:%';--> statement-breakpoint
UPDATE "listing" SET "raw_payload" = "raw_payload" - 'seller' WHERE "raw_payload" ? 'seller';
