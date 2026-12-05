# TCG Radar

Deal finder for graded Pokémon cards: live eBay listings vs. market reference prices, landed cost to EU buyers, push alerts.

## Layout

```
apps/mobile      Expo (React Native) app: iOS + Android, the main product
apps/web         Next.js landing page + waitlist (static export)
apps/api         Fastify REST API
apps/worker      BullMQ background jobs (catalog sync now; eBay ingest, watch checks, push later)
packages/core    Domain logic, pure functions (search-query parsing, grade keys, normalisation)
packages/connectors  External data sources behind interfaces (TCGdex catalog now; eBay next)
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
pnpm dev:api                  # http://localhost:4000/v1/cards/search?q=charizard%204/102
pnpm dev:worker               # nightly set sync + card enrichment every 30 min
```

Mobile app:

```bash
cp apps/mobile/.env.example apps/mobile/.env   # set EXPO_PUBLIC_API_URL to your LAN IP for a real phone
pnpm dev:mobile                                # press i / a, or scan the QR code
```

Without `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` the app runs in **dev mode** (no sign-in). With a key it shows
"Continue with Apple / Google" (enable both providers in the Clerk dashboard). Clerk needs a development build,
not Expo Go: `npx expo run:ios` / `run:android`, or `npx eas-cli build --profile development`.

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
| eBay Browse API | Live listings | Next step |
| PriceCharting | Graded reference prices | Paid, optional |

Card enrichment (rarity, variants, prices) costs one request per card, so the worker does it in batches
(`CATALOG_ENRICH_BATCH`, newest sets first), refreshing each card at most once a day.
