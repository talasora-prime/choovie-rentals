# Choovie Figma UI rollout

Status: presentation implemented across the existing matching routes. Live Figma access works. Final integrated typecheck, safe UI tests, production build, responsive route smoke, interaction checks, and automated accessibility audits passed.

GPT 6.1 Sol owns planning, orchestration, and independent review. Grok 4.7 owns implementation. Planka and Figma stay read-only. No commits, pushes, or deployments from this work.

## Current scope

The current ask covers the Figma design on every existing matching route, using the original cropped logo, hero, and posters, plus scoped hover, press, and navigation motion. That supersedes the older Homepage / Movies / Subscribe-only plan and the shared-shell freeze.

Existing uncommitted marketing components, legal pages, account views, and their tests stay. Existing backend, catalog, auth, and payment behavior stays authoritative. This work does not add backend functionality, mock a successful payment, invent account or order records, or invent product-detail URLs.

## Live frames

Figma file `3B2dESKi8IMStOWX7wgm7I`: https://www.figma.com/design/3B2dESKi8IMStOWX7wgm7I/Choovie

Live design context was read successfully. The exact frame map is `/tmp/choovie-figma-context/frame-map.json`. Each named text file there is the original Figma React/Tailwind reference (visible copy, layout, and typography). Each named PNG is a screenshot. Page XML holds the layer tree. Those files are read-only reference. They are not source to paste, and no Figma URL is used at runtime.

| Context | Node |
| --- | --- |
| home-desktop | `71:1517` |
| home-mobile | `448:3959` |
| movies-desktop | `7:5` |
| movies-mobile | `592:6323` |
| shows-desktop | `296:4751` |
| shows-mobile | `1288:11017` |
| coming-soon-desktop | `1460:10478` |
| subscribe-desktop | `529:11488` |
| subscribe-mobile | `529:11589` |
| faq-desktop | `985:792` |
| faq-mobile | `1483:549` |
| cart-empty | `413:2952` |
| cart-filled | `759:943` |
| checkout-desktop | `785:10716` |
| queue-guest | `392:2224` |
| queue-subscriber | `392:1999` |
| detail-desktop | `1711:43214` |
| detail-mobile | `1711:43877` |
| account-dashboard | `339:2519` |
| account-mobile | `728:2445` |
| auth-login | `1106:8533` |
| legal-privacy | `580:7967` |
| legal-terms | `580:10233` |

Movies frames exist. The earlier claim that Movies desktop and mobile were blocked, that capture died on a Chromium CDP timeout against page node `4:5`, and that manual Movies exports were still required, is resolved history. Subscription frames were never Movies evidence.

Some large frames returned metadata rather than complete code. Page XML and screenshots cover those gaps. Do not invent a node id that is not in the map.

## Assets and typography

Cropped artwork, the wordmark, FAQ insets, and the three Latin variable fonts live under `public/figma/`. The asset manifest is `docs/figma/assets.md`. That file owns filenames, crop boxes, and font byte sizes. This rollout does not edit it.

`src/components/marketing/figma-assets.ts` exports `HERO_IMAGE`, `CHOOVIE_LOGO`, `FEATURED_MOVIES`, `FEATURED_SHOWS`, `FAQ_ACCOUNT_CONTROLS`, `FAQ_ACCOUNT_DATES`, and `posterForTitle`. Homepage editorial cards use those exact named crops. A featured title that already exists in the catalog links to `/product/<slug>`. Otherwise the card searches the existing catalog by name. Editorial cards are not a catalog record, an availability claim, or a new product.

`posterForTitle` matches a normalized title only: Unicode normalize, apostrophe and dash folding, case fold. It does not fuzzy-match and it does not pair one title's crop with another name. A positive year is checked only when that mapping records a verified source year. A different positive year returns no poster. Name-only calls, and titles with no verified year, still match on the name.

Made is the one verified year. Detail frame `1711:43221` labels the crop Made (2001), so `posterForTitle("Made", 2001)` returns `/figma/posters/made.webp`. The sample catalog's Made (2026) is a different film and does not receive that crop. `posterForTitle("Made")` still returns it. Johnny Mnemonic and A Brighter Summer Day stay name-only. Sample titles with no Figma art, including Night Harbor, Paper Moons, The Long Field, Signal, and Glasshouse, stay the missing-poster state.

The root layout loads Sora, Libre Franklin, and Inter with `next/font/local` from `public/figma/fonts/sora-latin.woff2`, `libre-franklin-latin.woff2`, and `inter-latin.woff2`. `--font-sora`, `--font-libre`, and `--font-inter` are set on `html`. Account and legal surfaces consume those variables. There is no `next/font/google` fetch at build or runtime. The earlier Next/font HTTP 500 (`@vercel/turbopack-next/internal/font/google/font`) came from that network font coupling and is fixed by the local font files.

Nine PNGs under `docs/ui-evidence/baseline/` are those font-error overlays, captured at 390, 768, and 1440 for home, movies, and subscribe. They are not successful Choovie UI screenshots. Keep the files. Do not use them for fidelity, and do not treat a guest-UI comparison against them as evidence.

## What the pages do

Shared chrome keeps the existing account, cart, search, and navigation destinations, including long account-name fit. The logo API is unchanged. Content width is 1280px inside a 1440 desktop frame, with about 80px side margins and 20px mobile gutters. Breakpoints are 390 mobile, fluid 768 tablet, and 1440 desktop. Night `#03002b`, gold `#ce9143`, white, soft dividers, and muted labels follow the frames. Gold actions are pill-like where the reference is, with 44–48px targets.

Motion is scoped CSS on transform and opacity. Shared tokens are `--ease-out`, `--ease-press`, `--motion-fast` (140ms), `--motion-base` (220ms), and `--motion-slow` (360ms). Cards may lift and poster images may zoom. Pressed controls scale slightly. Dropdowns and accordions transition. `src/app/template.tsx` wraps each route in `.choovie-route-enter`, and `@view-transition { navigation: auto }` covers document navigations where the browser supports it. Next client transitions stay instant. There is no autoplay, no animated layout size, no global transform on navigation text, and no new motion dependency. `:focus-visible` remains. `prefers-reduced-motion: reduce` removes transforms, route-entry animation, view transitions, and smooth scrolling without hiding server-rendered content.

Movies (`/product-type/movies`) keeps `findTitles` and the loaded catalog. Format, genre, rating, year bounds, sort (newest, oldest, title), and grid/list view are query state on the existing URL. Refinement runs on the loaded page only. When the server total is larger than the loaded set, the page says so. A control does only what its label says. Shows (`/product-type/tv-shows`) and Coming soon (`/product-type/coming-soon`) render the Figma filter chrome and an honest empty state: no invented discs, dates, or formats. Title detail (`/product/[slug]`) keeps the existing poster contract and route. Exact-match art is used; everything else is the missing-poster state.

Subscribe (`/subscribe`) shows the existing plan prices and sends each plan to `/my-account?plan=<slug>`. FAQ (`/faq`) is the designed accordion with the local account insets. Cart (`/cart`) and checkout (`/checkout`) are designed empty states: zero items, no checkout action, no fake cart. The queue (`/movie-que`) asks a guest to log in, and a signed-in member without queue data does not see invented rows. The filled-cart and subscriber-queue frames are visual context only.

Account (`/my-account` and its existing sections) and the legal pages (`/privacy-policy`, `/terms-and-conditions`) keep their server calls, actions, redirects, form names, and legal prose. Login, registration, password reset, and the dashboard use the shared local fonts. Empty orders, subscriptions, addresses, and payment methods stay empty.

## Backend boundary

Do not modify `src/lib/**`, `src/db/**`, `src/auth.ts`, `src/app/api/**`, account actions, migrations, scripts, infrastructure, package manifests, or lockfiles for this UI work. Do not add Stripe, payment, cart, queue, search, or checkout APIs. Do not change plan prices, title payloads, session behavior, or route destinations. Route files may change presentation only.

The earlier suggestion to implement Stripe checkout stays withdrawn. Payment, auth, and confirmation frames are reference, not permission to build those flows. Static catalog fallback through `searchTitles` remains when Typesense is unconfigured. Configured search still accepts unknown slugs and preserves their fields.

`AUTH_SECRET` is required for auth. There is no insecure persisted default. A local preview may set an ephemeral secret in the process environment and may run with `TYPESENSE_API_KEY` empty so the existing static catalog fallback is used. That does not change source or the user's env files. Existing local Typesense on port 8108 is not assumed to be running. Real setup stays in the README: Docker Compose, migrate, seed, and search index.

## Historical notes

These are closed. They are recorded so an older status line is not revived.

- The first plan covered three cards only: Marketing homepage, Movies catalog, and Subscribe. Parallel tracks waited on a foundation pass, and Movies waited on manual exports. The current scope is every matching route above, and the frames are already extracted.
- Figma REST was described as unavailable. Live design context for this file was retrieved; the frame map is the source of node ids.
- No editorial inventory was asserted at plan time. The homepage inventory is now the featured title list in `figma-assets.ts`, mapped in `docs/figma/assets.md`. It is editorial art, not catalog data.
- Shared header, footer, and font files were protected pending a separate package. Local fonts and the current shell are in place. Account and legal layouts were not restyled by broad global rules.
- `opencode-zen/grok-4.7` returned insufficient funds during planning. Implementers use Grok 4.7 through the working session provider. That note does not change ownership.

## Verification

Final integrated verification passed after the accessibility fixes:

- `npm run typecheck` passed.
- `npm run test:legal` passed: 15 files, 70 tests.
- `npm run build` passed and generated all 22 routes.
- Production server smoke checked 24 routes at 390px and 1440px, plus the ten primary routes at 768px: 58 checks, all HTTP 200, no horizontal overflow, no broken images, and no runtime error dialogs.
- Mobile filter drawer opens with focus on Close, traps Tab, closes on Escape, restores focus, and restores page scrolling.
- Explicit movie sort preserves search, format, genre, year, and view parameters.
- FAQ search and disclosure reveal the matching answer.
- Homepage poster hover uses the 360ms transform transition.
- Cart panel opens with the truthful empty state and closes on Escape.
- Reduced-motion mode keeps closed FAQ answers hidden and disables route-entry animation.
- Product detail for sample catalog Made (2026) uses the missing-poster state and keeps Add to cart disabled.
- Automated axe-core 4.13.0 audits passed on the primary public, legal, account, cart, checkout, and queue routes. The desktop auth heading and FAQ landmark fixes are included in the rebuilt server.

The nine baseline PNGs remain historical font-error overlays and are not fidelity evidence. Screenshots from the production smoke run are stored under `docs/ui-evidence/figma-current/`.

