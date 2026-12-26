# Security review

2026-12-26, by a reviewer who wrote none of the site. Everything ran against a copy on one computer: the production build behind Caddy, with its own Postgres and Typesense. No Stripe key was used and no email was sent.

Run it again: `npm run test:security` (part of `npm test` and CI). The attack on a running copy is `tests/security/running-app.mts`. It refuses any address that is not on this computer.

## Faults, worst first

| # | Fault | Proof | State |
| --- | --- | --- | --- |
| 1 | A setup message from Stripe that came late put a removed card back, as the default card | `cards.test.ts` | Fixed: a removed card is remembered in `stripe_events` and refused |
| 2 | The login limit could be avoided: hidden characters in the name found the same account but started a new count | `login.test.ts` | Fixed: the name is cleaned before counting |
| 3 | About 100 wrong tries an hour, from 10 or more addresses, kept the real member out everywhere | `login.test.ts` | Fixed for an address where the member logged in during the last 60 days, and for the address that used a reset link |
| 4 | A cookie copied before log out still works after it, up to 12 hours, or 30 days with "remember me" | `auth.test.ts`, `running-app.mts` | Fixed after the review: every login has an id, log out writes it to `ended_logins`, and each page, action and API refuses it. "Log out on all devices" ends them all |
| 5 | One search cut in the middle of an emoji switched Typesense off for everybody for 30 seconds. Postgres answered | `public.test.ts` | Fixed |
| 6 | `/_next/image` resized pictures for anyone and had no noindex. The site does not use it | `public.test.ts` | Fixed: it answers 404 |
| 7 | `?genre=%00` and three other catalog filters gave a 500 | `public.test.ts` | Fixed |
| 8 | `GET /api/cart` and `/api/queue` had no `Cache-Control` | `public.test.ts` | Fixed: `private, no-store` |

The tests for 1 to 3 and 5 to 8 failed before the fix and pass now.

## Open

For the owner or lane G (account):

- **Lockout, what is left.** During an attack a member on a new address must use a reset link.
- **Email addresses are not verified.** Anyone can register, or change to, an address of somebody else. Settle this before `EMAIL_DELIVERY=live`: that person would get our mail, with a name the sender chose. Registering also tells whether an address has an account (10 tries an hour for each visitor address).
- Anyone can ask for reset links for a member (5 an hour), and each new link ends the one before.
- `rate_limits` holds login names as typed for up to an hour, and address plus login name for 60 days after a login. The second is new, from the fix for fault 3. The privacy policy may need it.

For the lane that does payments, before going live:

- **A mistyped or live `STRIPE_SECRET_KEY` turns on the preview gateway without a word**, and plans then start without payment. This is what the code says it does, and fine for a preview. Live must refuse to start instead. Place: `stripeTestConfigured()` in `src/lib/stripe.ts` and `gatewayName()` in `src/lib/payments/index.ts`.

Small:

- Fixed after the review: when the database failed, Next.js logged the failed query with its values. Now the log has the kind of statement and the error code (`src/db/errors.ts`, `db-errors.test.ts`).
- `/api/search` and trying discount codes at `/subscribe/start?code=` have no limit. Codes that must stay secret should be long.
- `next build` copies `.env` into `.next/standalone`. The images are built from `git archive`, so it does not get into them. Don't ship a build made by hand.

## What was checked

**Pages** (54). Each was asked for as a visitor and as another member, in five ways: normal, as the browser's inner request, with a made-up router state, and as two kinds of prefetch. Checked: no data of member B, 404 for staff pages, `no-store`, noindex. All good.

- Public: `/`, `/20off`, `/faq`, `/search`, `/product-type/{movies,tv-shows,coming-soon}`, `/product/[slug]`, `/privacy-policy`, `/terms-and-conditions`, `/styleguide`, `/subscribe`, `/subscribe/{start,change,welcome}`
- Member: `/cart`, `/checkout`, `/checkout/placed/[id]`, `/movie-que`, `/my-account` and `account-details`, `addresses`, `addresses/{billing,shipping}`, `log-out`, `lost-password`, `orders`, `payment-methods`, `payment-methods/add`, `register`, `reset`, `subscriptions`
- Staff: `/staff`, `boxes/[number]`, `boxes/[number]/slip`, `check-in`, `codes`, `codes/[code]`, `emails`, `emails/[id]`, `fees`, `find`, `jobs`, `log`, `members`, `members/[id]`, `orders`, `orders/slips`, `titles`, `titles/[slug]`, `titles/[slug]/edit`, `titles/[slug]/labels`

**Server actions** (62). Except for the public ones, each was called directly with the ids of member B. Staff actions were called as a visitor and as a member, member actions as a visitor. The database had the same content before and after. All were also sent ten kinds of strange arguments, except `logoutAction` and `runDailyAction`: some give a plain 500, none shows server details.

- `my-account/actions.ts`: cancelPlan, changeEmail, changePassword, copyAddress, defaultCard, keepPlan, login, logout, lostPassword, newPassword, pausePlan, payMonth, register, removeCard, reportDamage, resumePlan, saveAddress, saveName, shipSingle. Member A also used the box, disc and card of B in shipSingle, reportDamage, defaultCard and removeCard: "couldn't find" each time.
- `subscribe/actions.ts`: logInForPlan, payAndChange, payAndStart, registerForPlan, useAnotherAccount
- `checkout/actions.ts`: placeOrder. `lib/cart/actions.ts`: fillOrder, moveBack, putBack, startOrder. `lib/payments/card-actions.ts`: readStripeKey, saveCard, startCardSetup
- `staff/_actions/boxes.ts`: acceptSingle, chargeMissing, checkIn, correctTracking, delivered, finishPacking, markLost, newLabel, pack, reportIssue, returnScanned, ship, unpack
- `staff/_actions/office.ts`: approveFee, retryFee, waiveFee. `upkeep.ts`: createCode, runDaily (admin only), sendAgain, switchCode, updateCode
- `staff/_actions/stock.ts`: addCopies, addFormat, confirmDisc, hideTitle, moveCopy, undoAddCopies, undoCopy, updateDisc, updateTitle

**Routes.** `/api/account/stripe/webhook`, `/api/auth/*`, `/api/cart`, `/api/contact`, `/api/health`, `/api/jobs/{daily,emails}`, `/api/queue`, `/api/search`, `/media/*`, `robots.txt`, `sitemap.xml`, icons.

| Subject | Result |
| --- | --- |
| Sessions | A password change ends copied cookies and keeps the member in. A lost role closes `/staff` at once. Log out ends the login, also in a copied cookie, and only that one. Without the database nobody is logged in |
| Cookies behind Caddy | `__Secure-`, `HttpOnly`, `Secure`, `SameSite=Lax` |
| Reset links | Stored as a hash, one use, 60 minutes. Read, plus the tests of the first reviewer |
| Going to another site | `next=`, `callbackUrl`, `X-Forwarded-Host` and 22 old addresses with `//`, `\` and encoded forms: all stay on the site |
| Requests from another site | Foreign, `null` and look-alike origins are refused |
| Webhook | Without a secret 503, live on the running copy. Wrong, old and live-mode messages: existing tests in `tests/review` |
| Money | Amounts are worked out on the server. Live Stripe keys are refused |
| Visitor address | Forged `X-Forwarded-For`, `CF-Connecting-IP`, `X-Real-IP`, `True-Client-IP` and `Forwarded` through Caddy all counted as the one real address. The Cloudflare step was only read and unit-tested |
| Jobs | Without, with an empty and with a wrong secret: 404 |
| Input | SQL has parameters. Tags in names, notes and addresses are escaped for staff. JSON-LD escapes `<`. 3,000 odd searches before and 1,076 after the fix. 30 MB bodies are refused or ignored |
| Files | `/media` and `/_next/static` with `..`, encoded and NUL paths: 404 or a redirect inside the site |
| CSP | A new nonce for each request, on every script. `unsafe-eval` and `ws:` only in development |
| Secrets | None in the browser files, no source maps there. Git history has only placeholders. `/api/health` shows status and commit |
| Packages | `npm audit --omit=dev`: 0 |
| Preview | noindex on pages and routes. Email is held unless `EMAIL_DELIVERY=live` |

## Not checked

The real server, its firewall, Cloudflare and Caddy settings (only read). Real Stripe test payments and the card form. The Docker images themselves. Heavy load from many computers.
