# Holo Hunter

Deal finder for graded Pokémon cards: live eBay listings vs. market reference prices, landed cost to EU buyers, push alerts.

## Layout

```
apps/mobile      Expo (React Native) app: iOS + Android, the main product
apps/web         Next.js landing page + waitlist (static export)
apps/api         Fastify REST API
apps/worker      BullMQ background jobs (catalog sync now; eBay ingest, watch checks, push later)
packages/core    Domain logic, pure functions (search-query parsing, grade keys, normalisation)
packages/connectors  External data sources behind interfaces (TCGdex catalog, eBay Browse API, ECB FX)
packages/services    Listing pipeline (fetch → grade → match → store → query) and FX, shared by API + worker
packages/db      Drizzle schema + migrations (PostgreSQL)
```

## Getting started

Requirements: Node 22+, pnpm 10, Docker (or local PostgreSQL 16 + Redis 7).

```bash
pnpm install
cp .env.example .env
docker compose up -d          # postgres + redis
pnpm db:migrate               # create tables (incl. pg_trgm)
pnpm sync:catalog             # ~15 s: all sets + ~21k cards from TCGdex, then details for the first 500
pnpm sync:fx                  # ECB exchange rates (EUR, USD, GBP, HUF, …)
pnpm dev:api                  # http://localhost:4000/v1/cards/search?q=charizard%204/102
pnpm dev:worker               # nightly set sync + card enrichment every 30 min
```

Mobile app:

```bash
cp apps/mobile/.env.example apps/mobile/.env   # set EXPO_PUBLIC_API_URL to your LAN IP for a real phone
pnpm dev:mobile                                # press i / a, or scan the QR code
```

Without `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` the app runs in **dev mode** (no sign-in). With a key it shows
"Continue with Apple / Google". Clerk needs a development build, not Expo Go:
`npx expo run:ios` / `run:android`, or `npx eas-cli build --profile development`.

### Auth (Clerk)

- Clerk dev instance: Google + Apple + email code enabled, passwords off, Native API on,
  redirect URL `tcgradar://sso-callback` allowlisted, session token carries an `email` claim.
- API: set `CLERK_PUBLISHABLE_KEY` (same `pk_...` as the app). Session tokens are verified with the issuer's
  public JWKS (or offline with `CLERK_JWT_KEY`); **no Clerk secret key is used anywhere**.
  The first authenticated call creates the `app_user` row. `GET/PATCH /v1/me`.
- Without `CLERK_PUBLISHABLE_KEY` (and `NODE_ENV` ≠ production) every API request acts as a single dev user.

Landing page: `pnpm dev:web` → http://localhost:3000 (posts to `POST /v1/waitlist`).

## Tests

```bash
pnpm test        # unit tests + API/worker integration tests (need the database from DATABASE_URL)
pnpm typecheck
```

## Data sources

| Source | Used for | Notes |
|---|---|---|
| TCGdex (api.tcgdex.net) | Sets, cards, images, raw Cardmarket + TCGplayer prices | Free, no key. Digital-only TCG Pocket sets are skipped. |
| eBay Browse API | Live listings (US, UK, DE), shipping quoted to `DELIVERY_COUNTRY` | Needs `EBAY_CLIENT_ID` / `EBAY_CLIENT_SECRET`; without them the API serves clearly-marked DEMO listings |
| ECB (www.ecb.europa.eu) | Daily EUR reference rates for currency conversion | Free, no key |
| PriceCharting | Graded reference prices | Paid, optional |

Card enrichment (rarity, variants, prices) costs one request per card, so the worker does it in batches
(`CATALOG_ENRICH_BATCH`, newest sets first), refreshing each card at most once a day.

## Listing pipeline

`GET /v1/cards/:id/listings?graders=PSA&minGrade=8&currency=HUF` and `GET /v1/listings/search?q=Pikachu&graders=PSA&minGrade=5`:

1. **Fetch** `"<name> <number>/<set size>"` from each eBay marketplace (cached `LISTINGS_MAX_AGE_MIN`, concurrent requests deduplicated).
2. **Classify** the title: lots, sealed product, proxies, "pick your card", empty slabs and non-English cards are kept out.
3. **Grade**: eBay item specifics first, then the title (`PSA 10`, `BGS 9.5`, `CGC PRISTINE 10` …); grading bait such as "PSA 10 ready" or "potential PSA 9" is treated as raw.
4. **Match** to a catalog card by name, number and printed set size (`4/102` vs `4/130`); below 0.7 confidence the listing is not attached.
5. **Store** with price history (a snapshot on every price/shipping change) and **serve** cheapest-first in the requested currency.

Connecting eBay: create a production keyset at developer.ebay.com, put the App ID / Cert ID into `.env`
(`EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET`), optionally `EBAY_CAMPAIGN_ID` from the eBay Partner Network, restart the API.
