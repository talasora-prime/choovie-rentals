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

```bash
docker compose up -d        # Postgres and Typesense
cp .env.example .env.local  # then fill in AUTH_SECRET and your Stripe TEST keys
npm install
npm run db:push             # create the tables
npm run db:seed             # three plans and a sample catalog
npm run search:index        # load the sample catalog into Typesense
npm run dev                 # http://localhost:3000
```

Pages read the sample catalog in `src/lib/catalog.ts` until the Movies catalog card moves them to
Postgres and Typesense, so `npm run dev` works even before the database is up.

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
- Never commit `.env.local` or any key. Never use a live Stripe key.
