# Holo Hunter roadmap

Business model: subscription (Free / Pro / Dealer) + eBay Partner Network affiliate links. No ads.
Launch: Android first, Hungarian collector community, English UI.

## Done

- Weeks 1–2: catalog (TCGdex), eBay Browse pipeline (grade detection, matching, decoy filter), FX, Clerk auth, Expo app
- Week 3: landed cost to the EU (EU / IOSS / import), deal label vs. market reference, 7 eBay marketplaces,
  gunmetal native UI, demo listings for every card
- Week 4: watchlist, alerts, Expo push, hot deals sent to Pro/Dealer users even for cards they don't watch

## Polish ✅

- [x] Auctions: "Current bid · Xd left" badge; a deal rating only in the last 3 hours (shown as "Bid −X%"), never at the
      top of "Best deal", not in the median of asks or the card's "Lowest now" / "Best deal" stats
- [x] Listing type filter: Any type / Buy now / Auctions; auctions sort "Ending soon" first (switchable to cheapest / best deal)
- [x] "Below asks" label when the reference is the median of asking prices; "Under market" only for real market data
- [x] Card back placeholder for missing art, memory + disk image cache, high → low image fallback

## Languages (before the beta)

- [x] English is the default and the fallback for any missing text; the UI follows the phone's language
      (read without an extra native module, so no new APK), with a manual choice in Profile
- [x] Round 1: Hungarian, German, French, Italian, Spanish, Dutch, Polish; prices in the language's number format
- [x] Push notifications in the user's language (app_user.locale, sent by the app)
- [x] `pnpm --filter @tcg/mobile i18n:check`: every language has every text with the same {placeholders}
- [x] Round 2: Portuguese, Czech, Slovak, Romanian, Swedish, Danish, Finnish, Norwegian, Greek, Croatian, Slovenian,
      Bulgarian, Lithuanian, Latvian, Estonian (23 languages in all, CLDR plural forms, push wording for each)
- [x] Each country gets its own currency (HU → Ft, PL → zł, CZ → Kč, SE/DK/NO → kr, CH → CHF, GB → £, euro countries → €)
      and its own VAT for delivery, from the phone's region or the chosen language; a manual currency choice wins;
      push notifications use the same currency
- [ ] Delivery outside the EU (GB, NO, CH): landed cost still falls back to Hungary
- [ ] Native speakers check the translations (Hungarian first)

## Card scanner + collection

Scan a card → current price, live sellers, estimated sale price, price trend; save it to "My collection".

- [x] Camera scan with on-device OCR (Google ML Kit via expo-text-extractor, free, no server): card name, collector number
      (`025/165`, `TG23/TG30`), set size and printed set code; photos never leave the phone; typing as a fallback
- [x] Match against the catalog (number + name similarity + set size + set code); opens the card when sure, else 2–3 candidates
- [ ] Graded slabs: read the PSA cert number from the label → PSA public cert API (card + grade); check licence terms
- [x] Condition picked by the user (NM / LP / Played), never guessed from the photo
- [x] Result screen:
  - current price (Cardmarket / TCGplayer raw, median of asks for graded)
  - live EU eBay listings with landed cost
  - ✅ card page after a scan: prices, live listings, history; "Add to collection" shows value and what an eBay sale leaves
  - estimated sale price, clearly marked as an estimate: Cardmarket trend + lowest asks, minus eBay fees (~13%) and shipping → "you'd keep about X"
  - (sold prices need eBay Marketplace Insights, restricted access)
  - price trend from the 1/7/30-day averages now; full chart with week 5
- [x] "My collection" tab: total value and its change ("+4 300 Ft this week"), raw by condition, slabs by grade, paid price, edit/remove
- [x] Plans: Free up to 50 cards, Pro unlimited
- [ ] Value alerts for Pro ("your Charizard is up 20%")
- [ ] New dev build/APK (camera, OCR, photo picker, share target are native modules): double-click `apk.bat`
- [x] Card recognition from a picture in the gallery (same OCR + matching as the camera)
- [ ] Later: image-based recognition (match the photo against TCGdex images) for glare, old cards, promos, Japanese cards
- [ ] "Worth grading?" calculator: raw value vs. PSA 9 / 10 value minus the full EU cost of grading
      (fee, shipping out and back, customs + VAT on return) → "+45 000 Ft at PSA 10, −3 000 Ft at PSA 9"
- [ ] Set completion + missing-cards list: "34/191 of Surging Sparks", cheapest landed price for each missing card (affiliate)

## Sealed products

Booster packs, booster bundles, Elite Trainer Boxes, booster boxes.

- [x] `product` table + catalog generator from the TCGdex set list (Sun & Moon → Mega Evolution; booster box only for main sets,
      booster bundle since Sword & Shield; promos, energy and sub-sets have none) — synced on API and worker start
- [x] Title recognition: product type + set (a specific set wins over the era name; two sets in one title = no match); English only
- [x] Decoy filter: resealed, weighed, searched, empty, opened, loose, art card, code card, proxy, box only, lots, cases,
      tins/blisters/collection boxes, Pokémon Center ETBs (another product at another price)
- [x] eBay categories: 183456 sealed packs, 261044 sealed boxes
- [x] Reference = median of asking prices → "Below asks" label
- [x] Hot deals only for boxed products (never single packs), ≥25 % under the other asks and ≥20 % under the next one, seller ≥ 98 %
- [x] Demo listings for products (with decoys)
- [x] App: Cards / Sealed / Listings switch in search, kind chips, product screen
- [ ] Products on the watchlist + push for sealed hot deals (the alert pipeline is card-only today)
- [ ] Validate recognition accuracy once the live eBay key is in

## "Is this a good price?" — share to Holo Hunter

Facebook groups/Marketplace have no API (Groups API removed in April 2024) and scraping is against Meta's terms
and GDPR-risky, so we never collect them. Instead the user shares a post to the app themselves:

- [x] Android share target (text + screenshot) via expo-share-intent; screenshots are read on the phone (OCR).
      A shared bare link (what Facebook shares) gets a "share a screenshot instead" note: we never fetch it
- [x] Also: pick a screenshot from the gallery, or paste the text (Search → price tag button)
- [x] Parse card / grade / price / currency from free text (several cards per post, "120e", "45.000 Ft", "€120")
- [x] Verdict screen: price vs. market reference and the cheapest EU eBay listing (landed); pick the card when unsure,
      type the price when the post has none; "Open card" leads to watch / collection
- [x] Free for everyone (acquisition feature); the shared text is read for the check and not stored
- [ ] Validate on real Hungarian group posts (screenshots) once the new APK is in
- [ ] Later: one-tap "share this deal" from the app to groups (affiliate link) for admins/members

## Deal quality

- [ ] Seller bundles: "this seller has 3 cards from your watchlist — one shipping fee (and one €10 clearance fee), save X"
- [ ] Risk flags on listings: new seller account, few ratings, price too good, graded slab shipped from CN, stock photo

## Dealer plan (needs a clear extra to be worth €19)

- [ ] Profit finder: a feed of listings whose landed price is well under what the card sells for on Cardmarket,
      after selling fees and shipping → "buy for €58 delivered, sells for ~€75, you keep ~€12"
- [ ] Custom radar rules: saved searches with own thresholds ("any PSA 10 from the SV era under €60", "−25% or more on
      cards over €100"), pushed like hot deals
- [ ] Faster checks for watched cards (every 5 min instead of 30)
- [ ] Inventory: collection/stock export to CSV (bookkeeping, insurance), bulk import
- [ ] More watches, more alerts per hour

## Android widget

- [ ] Home-screen widget: collection value and today's best deal (after the collection is built)

## Live eBay

- [ ] Production keyset (registration in progress), check API licence terms for commercial price comparison
- [ ] Validate on ~50 cards: match, grade and exclusion accuracy; category IDs per marketplace
- [ ] Structured Grade/Cert fetch (getItem) for deal candidates only

## Infrastructure

- [ ] Cloud: managed Postgres (Neon) + Redis (Upstash) + API/worker host (Railway/Render)
- [ ] Firebase/FCM for Android push, new APK

## Week 5 ✅

- [x] Daily price record per card and grade (`price_daily`, EUR): lowest and median buy-now ask, market reference;
      written on every scan, demo listings never stored
- [x] Price history chart on the card page: market line (Cardmarket trend, daily) + lowest ask, 1W / 1M / 3M / 1Y,
      change over the range, drag to read a day, grade switch, Cardmarket 7/30-day averages; drawn without an SVG
      module (no new APK); demo mode shows a generated history, clearly marked
- [x] Price-cut alerts: a watch can alert when a seller lowers a matching listing by 10 / 20 / 30 % (price + shipping
      vs. its highest price in the last 30 days), in all 23 languages
- [x] Reference prices on the card page in the user's currency
- [ ] Market-level drop alert ("the market price of your card fell 15 % this week") once a few weeks of history exist

## Launch

- [x] Tapping a push opens the alert's card (also when the app was closed)
- [x] "Not this card" flag on every listing (wrong card / printing / grade) for beta testers; `jelzesek.bat` lists the reports with what today's rules make of them
- [x] "Shipping X% of the price" label when postage is half the item price or more

- [ ] Weekly "Top 5 deals in the EU" digest (push/e-mail) + a shareable image/post for the Hungarian groups (before the beta)
- [ ] Referral: the invited user gets a 7-day Pro trial; the inviter is rewarded only when the invitee pays their first
      subscription (self-invites gain nothing). One trial per device, Google Play trial rules, max 12 months of rewards per year
- [ ] 2–3 collector advisors before the beta (free lifetime Pro for weekly feedback)
- [ ] Closed beta with 20–50 collectors
- [ ] Payments (sole proprietorship, accountant), Google Play listing

Not doing: in-app trading/selling between users (moderation, fraud liability).

### Kill criteria

1. Live eBay measurement (1–2 weeks): fewer than 1 real hot deal per day on average → rethink Pro before spending more.
2. Closed beta (1 month): fewer than half of testers open the app weekly → change the features.
3. 3 months after paid launch: fewer than 5–10 subscribers → stop or pivot.
