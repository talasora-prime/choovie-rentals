# Choovie Rentals

4K Blu-ray and DVD rentals by mail, rebuilt by TalaSora Prime. The live site today is WordPress and
WooCommerce at choovierentals.com. This repository is the rebuild.

This week's goal is the **MVP, live for testing by Sunday 25 October**. Mark does the final deploy on
Xam's server. **Payments are demo only** (Stripe test mode). It is not production.

## Stack

| Part | Used for |
| --- | --- |
| Next.js (App Router) | Pages and poster images |
| PostgreSQL + Drizzle | Titles, discs, plans, queues, shipments (`src/db/schema.ts`) |
| Typesense | Catalog filters and search (`src/lib/search.ts`) |
| Stripe Billing, test mode | The three monthly plans (`src/lib/stripe.ts` refuses live keys) |
| Auth.js | Login, registration, password reset (`src/auth.ts`) |

The look is Choovie's own: Poppins, background `#020017`, white text, gold `#C9953A` buttons with
black labels and a 5px corner. The tokens are in `src/app/globals.css`.

## Run it on your workstation

You need Node 24 (see `.nvmrc`) and Docker with Compose v2.

```bash
cp .env.example .env                     # then fill in AUTH_SECRET and your Stripe TEST keys
docker compose up -d postgres typesense  # the database and search, nothing else
npm ci
npm run db:migrate                       # create the tables
npm run db:seed                          # three plans and a sample catalog
npm run search:index                     # load the sample catalog into Typesense
npm run dev                              # http://localhost:3000, with hot reload
```

Without `TYPESENSE_API_KEY`, pages read the sample catalog in `src/lib/catalog.ts`. With that key set,
catalog reads use Typesense and do not create or fill the collection; run `npm run search:index` for a
local sample index. A configured failure stays an error instead of switching to sample titles.
Catalog pages do not run the upgrade below.

## Legacy Coming Soon fields

`npm run search:upgrade` reads the Typesense `titles` collection. It is a dry run unless
`TYPESENSE_FIELD_UPGRADE=apply`. A dry run does not change the collection.

Apply adds only missing optional `comingSoon`, `releaseDate`, and `releaseOrdinal` fields. It does not
drop fields, delete documents, or recreate the collection. If an existing field has a different type,
the run stops and leaves that definition in place. Adding the fields does not fill them. A schema-only
apply can still return no Coming Soon rows; that empty result is not a completed backfill.

Set `TYPESENSE_BACKFILL_SOURCE` to update existing document ids. The match key is a unique slug. A
duplicate slug, a conflicting value, or an unknown document is reported and left unchanged. A later
apply finishes only the documents that still differ.

- `postgres` reads `titles.coming_soon` and `titles.release_date`. A false/null row is default-shaped.
  `npm run db:seed` uses `onConflictDoNothing`, so it does not repair those rows, and this upgrade does
  not write them into the index. `coming_soon` true, or an exact midnight release timestamp, is
  established. Apply refuses when every row is default-shaped.
- `known-sample` is a local demo. It maps existing documents onto `src/lib/catalog.ts` by exact slug and
  does not insert the sample catalog. Apply also requires `TYPESENSE_KNOWN_SAMPLE_DEMO=local`. Do not
  point it at a shared catalog.

Apply and `TYPESENSE_FIELD_UPGRADE=restore` require `TYPESENSE_UPGRADE_SNAPSHOT` to be an absolute path
outside this repository. The snapshot is written before any change. Restore copies only the snapshotted
`comingSoon`, `releaseDate`, and `releaseOrdinal` values back onto documents that still exist. It does
not delete documents added later, does not recreate removed documents, and does not revert other fields.
Dropping a field is not a rollback: a drop removes that field's values from every document.

A non-loopback Typesense host is refused unless `TYPESENSE_UPGRADE_REVIEWED=yes`.

To run the whole site the way staging does, in containers:

```bash
docker compose up -d --build --wait      # migrate runs first, then the site starts
docker compose run --rm tools npm run db:seed
docker compose run --rm tools npm run search:index
docker compose logs -f app
```

## Changing the database

1. Edit `src/db/schema.ts`.
2. `npm run db:generate` writes a new SQL file in `drizzle/`. Read it, then commit it with your change.
3. `npm run db:migrate` applies it. On staging, the `migrate` service applies it before the site starts.

Never edit a migration that is already on `main`. Add a new one.

## Docker Compose

Deployment is Docker Compose. `compose.yaml` runs:

| Service | What it does |
| --- | --- |
| `app` | The site: the `runner` target of the `Dockerfile`, a Next.js standalone server running as a non-root user, with a healthcheck on `/api/health` |
| `migrate` | Applies `drizzle/` migrations, then exits. `app` waits for it to succeed |
| `postgres` | PostgreSQL 18, data in the `postgres` volume |
| `typesense` | Typesense 30.2, data in the `typesense` volume |
| `tools` | On demand only: seeding and search indexing |

- Postgres and Typesense listen on 127.0.0.1 only. The site listens on `APP_BIND`, which is 127.0.0.1 unless
  you change it.
- Every service has a healthcheck and log rotation, and restarts unless stopped.
- The app, database and search engine are the developers' choice. If the team swaps one, change its service
  here, keep it reading settings from `.env`, and give it a healthcheck so `app` waits for it.

## Staging

Xam prepares the staging VM with Docker and Compose. Mark does the final deploy. On the VM:

```bash
git clone ssh://git@forgejo.obsidian-shards.com/interns/choovie-rentals.git && cd choovie-rentals
cp .env.example .env    # new POSTGRES_PASSWORD, TYPESENSE_API_KEY and AUTH_SECRET; Stripe TEST keys; APP_BIND
docker compose up -d --build --wait
docker compose run --rm tools npm run db:seed
```

To update: `git pull && docker compose up -d --build --wait`. Back up the `postgres` volume before a
migration that changes or drops data.

## The MVP cards and where they live

Every card is on the Choovie Rentals board at planka.obsidian-shards.com. A page that isn't built yet
shows its card name and its Done when line.

| Card | Route | State in this scaffold |
| --- | --- | --- |
| Framework and theme | `src/app/layout.tsx`, `globals.css` | Theme, stack and config in place |
| Header, search, and footer | `src/components/SiteHeader.tsx`, `SiteFooter.tsx` | Built; live search suggestions to do |
| Marketing homepage | `/` | Hero and featured titles |
| Privacy and terms | `/privacy-policy`, `/terms-and-conditions` | Stub |
| Movies catalog and filters | `/product-type/movies` | Grid, search and format filter on sample data |
| Title detail | `/product/[slug]` | Facts and format choice; Add to cart to do |
| Subscribe plans | `/subscribe` | The three plans; Stripe checkout to do |
| Login and account | `/my-account` | Stub; Auth.js wired, `authorize()` to do |
| Movie queue | `/movie-que` | Stub |
| Cart and checkout | `/cart`, `/checkout` | Stub |

After launch: Shows catalog (`/product-type/tv-shows`), Coming soon (`/product-type/coming-soon`),
Digital downloads, and FAQ and contact form (`/faq`).

## How we work

- Work on your own workstation most of the time. Staging is for checking, not for building.
- One branch per card: `card/title-detail`. Open a pull request into `main` and link the Planka card.
- Move the card to In review when it meets its Done when line. QA checks it on staging.
- Bugs go on the board as cards, with steps and a screenshot.
- Never commit `.env` or any key. Never use a live Stripe key.




