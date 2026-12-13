-- the same as 0016 for TCGplayer: printings TCGdex gives one TCGplayer product keep no TCGplayer price
DELETE FROM "reference_price" rp
USING "card" c
WHERE rp.card_id = c.id AND rp.source = 'tcgplayer' AND c.external_ids ? 'tcgplayer'
  AND EXISTS (SELECT 1 FROM "card" o WHERE o.id <> c.id AND o.external_ids->>'tcgplayer' = c.external_ids->>'tcgplayer');
