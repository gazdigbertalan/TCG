-- TCGdex gives some printings the same Cardmarket product (a regular card and its full art): that price belongs to
-- one of them, unknown which, so neither keeps a Cardmarket price (the catalog job keeps it so from now on)
DELETE FROM "reference_price" rp
USING "card" c
WHERE rp.card_id = c.id AND rp.source = 'cardmarket' AND c.external_ids ? 'cardmarket'
  AND EXISTS (SELECT 1 FROM "card" o WHERE o.id <> c.id AND o.external_ids->>'cardmarket' = c.external_ids->>'cardmarket');
