INSERT INTO "marketplace" ("id", "name", "base_currency", "country") VALUES
  ('ebay_fr', 'eBay FR', 'EUR', 'FR'),
  ('ebay_it', 'eBay IT', 'EUR', 'IT'),
  ('ebay_es', 'eBay ES', 'EUR', 'ES'),
  ('ebay_nl', 'eBay NL', 'EUR', 'NL')
ON CONFLICT ("id") DO NOTHING;
