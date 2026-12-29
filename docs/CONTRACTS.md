# Contracts between the lanes

Types win over this text. `WORKFLOW.md` wins over both on business rules. Need a change in a file another lane owns? Ask the lead, don't edit it.

## Who owns what

| Lane | Files |
| --- | --- |
| Lead | `src/db/schema.ts`, `drizzle/`, `src/lib/rentals/{types,rules,codes,state}.ts`, `src/lib/{clock,outbox,audit}.ts`, `src/components/ui/`, `src/app/globals.css`, `src/app/styleguide/`, `docs/` |
| A Catalog | `data/`, `scripts/build-posters.ts`, `scripts/import-*.ts`, `scripts/index-search.ts`, `src/lib/catalog/`, `src/lib/search*`, `src/lib/media.ts`, `src/app/media/`, `src/app/api/search/` |
| B Public pages | `src/app/{layout,page,template}.tsx`, `src/app/product-type/`, `src/app/product/`, header, footer, nav, `src/components/{home,catalog,shows,coming-soon,title,search,site}/` |
| C Member | `src/auth.ts`, `src/app/{my-account,subscribe,20off,movie-que,cart,checkout}/`, `src/app/api/{account,auth,cart,checkout,queue,subscribe}/`, `src/lib/{account,auth,cart,checkout,queue,payments}/`, `src/lib/{plans,stripe}.ts`, `src/lib/rentals/placement.ts`, `src/components/{account,cart,queue,commerce}/` |
| D Staff and rules | `src/app/staff/`, `src/app/api/jobs/`, `src/lib/staff/`, `src/lib/mail/`, `src/lib/email/`, `src/lib/rentals/{fulfilment,returns,fees,jobs}.ts`, `scripts/{jobs,make-staff}.ts`, `src/components/staff/` |
| E Content | `src/app/{faq,privacy-policy,terms-and-conditions}/`, `src/app/{not-found,error,global-error,robots,sitemap,opengraph-image}.*`, `src/app/api/contact/`, `src/lib/{faq,contact*}.ts`, `src/lib/seo.ts`, `src/components/{faq,legal}/` |
| F Platform | `Dockerfile`, `compose*.yaml`, `.github/`, `deploy/`, `next.config.ts`, `src/proxy.ts`, `src/lib/{rate-limit,client-ip}.ts`, `src/app/api/health/`, `e2e/`, `playwright.config.ts` |

Each lane **deletes** the first team's files it replaces, with the tests that only described the old look, and writes tests for behaviour.
A test about a rule (money, access, limits, replays) is moved or rewritten, never just dropped.

## Data

- **Title** = one catalog entry. A TV disc is its own title (`seriesSlug`, `seasonNumber`, `discNumber`).
- **Disc** = a title in one format, what a member queues and rents. **Copy** = one physical disc with a code like `CH-7K3QF`.
- Public pages list a title only when `hidden = false` and it has a `poster_key`.
- `preview_data = true` means format, sound, cost or stock is our starter data. Staff pages mark it. Public pages don't mention it.

## Catalog (A gives, B, C and D use)

`src/lib/catalog/types.ts`: `TitleCard`, `TitleDetail`, `CatalogQuery`, `CatalogPage`. `queries.ts`: `listTitles(query)`, `getTitle(slug)`,
`relatedTitles(slug)`, `shelf({section, sort, genre, limit})`, `suggest(q)`, `discOptions(titleIds)`. `url.ts`: `parseCatalogQuery(section, searchParams)`,
`catalogSearch(query, view)`. The first version reads Postgres; A puts Typesense behind the same functions and keeps Postgres as the
fallback. `GET /api/search?s=` returns `{ items: TitleCard[], total }`.

## A box, step by step

`open -> ready -> packed -> shipped -> delivered -> returning -> closed`. Allowed moves: `BOX_MOVES` in `rules.ts`.

| Step | Who | What changes |
| --- | --- | --- |
| Order placed | C `placeOrderInBox(tx, ...)` | Locks the member (`pg_advisory_xact_lock(hashtext(memberId), 0)`), asks `decidePlacement`, reserves one copy per disc (`for update skip locked`, copy `available -> reserved`), saves the order with `box_id` and `slot`. First order: box `open`, email `order_waiting`. Second: box `ready`, `ready_at`, email `order_preparing` |
| Single order asked | C sets `boxes.single_requested_at` | D: staff accept, `ship_single = true`, box `ready` |
| Packed | D | Every line's copy scanned by code. Another copy of the same disc may be swapped in. Open `disc_issues` replacements go into this box |
| Shipped | D | Tracking number, copies `reserved -> out`, email `box_shipped`. Refused while `shippingPaused` for that member, unless staff overrule with a reason (audited) |
| Delivered | D | `delivered_at` starts the return window |
| Return scanned | D | `return_scanned_at`, box `returning`, the pause ends |
| Checked in | D | One disc at a time by code: `condition`, copy back to `available` (or `damaged`, `lost`). Last disc closes the box, email `items_returned` |

`readRentalState(memberId)` in `state.ts` gives pages everything: plan, orders used and left, live boxes with discs, `next` (where the next order goes, or
why it waits, with a sentence to show) and `shippingPaused`.

### Queue and format

`/api/queue`: POST `{discId}` (or `{slug, format}`, or `{discIds}`: all or none, answers `added`), PATCH `{discId, place}` moves and `{discId, to}` changes the
format in the same place, DELETE `{discId}` or `{discIds}`. The format a member chose last is in the cookie `choovie-format` (`formatFromCookie`), written in the
browser and read there after hydration (`useLikedFormat`), so public pages stay the same for everybody. A list filtered on a format wins over it.

## Return rules (D, once a day, safe to repeat)

`returnView(box, at)` gives the stage. Day 16: `return_reminder`. Day 22 (after the return date): `return_overdue`. Day 28 without a scan: fee `label` $7.00.
Day 60 not received: fee `replacement` per disc, line `purchased`, copy `sold`. Every fee: insert `pending`, queue its notice and set `notified` in one
transaction, charge at the earliest `NOTICE_HOURS` later on a later run. A scan or check-in before the charge waives it. A return that USPS scanned
but that has not arrived by day 60 is listed for staff to decide and not charged by the job.

## Money

`chargeMember({memberId, purpose, amountCents, description, idempotencyKey})` for renewals and fees. `gatewayName()` comes from `PAYMENTS_MODE`:
`"stripe"` with a test key, `"preview"` records a payment and moves no money, `"off"` when the settings are wrong: nothing can be paid or started.
A card that is typed for a payment is a Stripe confirmation token: `payFor(..., { present: true, token })` pays with it, and `keepUsedCard` puts it on the
account when it paid. So the bank asks once. The page does this; `payment_intent.succeeded` and the daily job do it when the page went away.
Only Payment methods and a free first month save a card without a payment. Typed cards count toward the limit in `allowCardTry`.
Live Stripe keys are always refused. Rental lines are always $0.00.
Discount codes are checked on the server only, and wrong guesses are limited (`checkTypedCode`); `/20off` uses code `20OFF`; one use per member.

## Email

`queueEmail(tx, {kind, to, memberId, dedupeKey, data})` in the same transaction as the change. D's `src/lib/mail` renders each `EmailKind` from `data` and
decides if it may leave. On the preview site everything stays `held` and staff read it at `/staff/emails`. Never any @choovierentals.com address.
Dedupe keys: `<kind>:<box or order id>`; for fees `<kind>:<fee id>`.

| Kind | `data` |
| --- | --- |
| `welcome` | `name` |
| `password_reset` | `outboxId` only. Never the link |
| `subscription_started`, `subscription_changed`, `subscription_ending` | `planName`, `amountCents`, `periodEnd` |
| `payment_failed` | `planName`, `amountCents`, `due`, `reason`, `nextTry` (a day, null after the last try). Dedupe key `payment_failed:<payment id>`: one for each refused try of the daily job |
| `order_waiting`, `order_preparing` | `boxNumber`, `orderId`, `discs: [{name, format}]` |
| `box_shipped` | `boxNumber`, `trackingNumber`, `service`, `discs`, `hasWindow` |
| `return_reminder`, `return_overdue` | `boxNumber`, `dueDay` |
| `label_fee_notice`, `purchase_notice`, `damage_notice` | `boxNumber`, `amountCents`, `discs` |
| `items_returned` | `boxNumber`, `discs` |
| `contact_copy` | `name`, `email`, `question`. To `staff@choovie.invalid`: for reading at `/staff/emails`, never sent |

## Access

- `getSessionMember()` for members. Never take a member id from the browser.
- `requireStaff()` is the first line of every staff page, action and route. Others get a 404, not a hint. The role is read from the database each time.
- State-changing routes are POST/PATCH/DELETE and check the origin. Redirect targets from the URL go through one checker that only allows our own paths.

## Time

Use `now()` from `src/lib/clock.ts`, never `new Date()`, in anything a rule depends on. Days are Milwaukee calendar days.

## Platform (F gives)

- **Visitor and limits**: `clientKey(request)` from `src/lib/client-ip.ts` is the visitor's address as a limit key. `rateLimit({ key, limit, windowSeconds })` from
  `src/lib/rate-limit.ts` counts one try and returns `{ allowed, remaining, retryAfterSeconds }`. Start keys with the action: `login:<address>`.
- **Jobs** (D builds, F's systemd timers call): `POST /api/jobs/daily` once a day at 10:00 Milwaukee time and `POST /api/jobs/emails` every 5 minutes, both with
  `Authorization: Bearer <JOBS_SECRET>` and no `Origin`. No or a wrong secret, or `JOBS_SECRET` not set: 404. Done: 200 with counts as JSON (no names or addresses, it goes
  to the server log). Failed: 500. Both are safe to repeat and to run at the same time. `npm run jobs -- daily|emails` does the same from a shell.
  `POST /api/jobs/server` with the same secret takes `{ "problems": ["..."] }` from `deploy/watch.sh` every 10 minutes. Staff see them under Today and Jobs.
- **Scripts on the server**: every `scripts/*.ts` is bundled into the tools image as `scripts/<name>.mjs`. So read files relative to the working directory, not `import.meta`.
- **Our own address**: on the server `request.url` and `nextUrl.origin` say `https://0.0.0.0:3000`. Redirect to a plain path; for links that leave the site (Stripe, email)
  use `siteUrl()` from `src/lib/seo.ts`.
- **Migrations**: the previous release must still run on the new schema, because a failed deploy goes back to the old image and never undoes a migration. Add first; drop or
  rename one release later.
- **Scripts in the browser**: every page gets a Content-Security-Policy with a fresh nonce. Next adds it to its own scripts. An inline `<script>` of ours needs
  `nonce={(await headers()).get("x-nonce")}`. No inline `onclick`. A page that is built ahead of time has no nonce, so pages stay rendered per request, as the root layout says.
  New outside hosts (frames, images) are added in `src/proxy.ts`.
- **Browser tests**: `npm run e2e` runs everything, `npm run e2e -- --project=journey-desktop` one rental from the first search to the check-in. Every journey test gets
  its own copy of the seeded database, its own server and a clock it moves (`site.addDays(3)`, `site.daily()`), so take `test` from `e2e/site.ts` and the steps from
  `e2e/people.ts`. It makes databases next to the one in `DATABASE_URL` and drops them again, only on this machine.
  For the live address there is `e2e/live.spec.ts`: see "Check the live site" in `deploy/README.md`.
