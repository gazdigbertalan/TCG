INSERT INTO "marketplace" ("id", "name", "base_currency", "country") VALUES
  ('ebay_us', 'eBay US', 'USD', 'US'),
  ('ebay_gb', 'eBay UK', 'GBP', 'GB'),
  ('ebay_de', 'eBay DE', 'EUR', 'DE')
ON CONFLICT ("id") DO NOTHING;
