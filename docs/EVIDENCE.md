# Evidence

What was checked, how, and what came out. Failures and gaps are listed as they are. Dates are 2026.

## The server

| What | How | Result | Date |
| --- | --- | --- | --- |
| VM 3002 `choovie-rentals` | Made on nypmox32389 as in DEPLOY.md; restarted once after the setup | 4 cores, 8 GB, 40 GB; app, database and search healthy | Dec 26 |
| Closed doors | SSH with a password; the app port from another VM | Both refused. The app port answers only VM 216 | Dec 26 |
| Backup and restore | `deploy/backup.sh`, then `deploy/restore-test.sh` into an empty database | 27 tables, 449 rows, all equal | Dec 26 |
| Live Stripe keys | `make-env.sh set` and the app's own check | A live key is refused in both places. Only test keys are on the server | Dec 26 |
| Stripe test webhook | One endpoint, three events; an unsigned message sent by hand | Refused with 400 | Dec 26 |
| VM 216, all other sites | Every address asked before and after the reload | Same answers as before | Dec 26 |

## The public address, https://choovie.talasoraprime.com

| What | How | Result | Date |
| --- | --- | --- | --- |
| DNS | One record added: `choovie`, proxied. Wildcard untouched | Resolves through Cloudflare | Dec 26 |
| Certificate and redirect | Opened over http and https | Let's Encrypt certificate; http goes to https with path and query kept | Dec 26 |
| Headers | Read from the live answer | CSP with nonce, HSTS, `noindex, nofollow`, no framing; robots.txt refuses all | Dec 26 |
| Pages and platform | `E2E_BASE_URL=... npm run e2e -- --project=chromium-desktop platform smoke` | 23 of 23 passed, a7603b5 | Dec 26 |
| **Whole journey, desktop and phone size** | `E2E_LIVE=1`, a temporary staff login: sign up, pay by Stripe test card, two orders, pack, ship, deliver, check in | Passed twice (17 s and 20 s); all 12 discs back on the shelf each time | Dec 26 |
| Stripe test messages | `stripe_events` table after the test payments | `payment_intent.succeeded` received and accepted | Dec 26 |
| VM 216, all other sites | `deploy/caddy/check-sites.sh` before and after each reload | Same answers; only the choovie line changed | Dec 26 |

## Speed on the live address

Phone Lighthouse, median of 3, `npm run speed`, version efea75b. The original was measured the same way (docs/evidence/compare/baseline.md).

| | Goal | Home | Movies | Original home |
| --- | --- | --- | --- | --- |
| Performance | 95 | 100 | 100 | 68 |
| Accessibility | 100 | 100 | 100 | 83 |
| Best practices | 100 | 100 | 100 | 58 |
| Main content visible (LCP) | 1.8 s | 1.28 s | 1.28 s | 3.64 s |
| Layout shift | 0.02 | 0 | 0 | |
| Blocked time | 150 ms | 45 ms | 82 ms | |
| Script, gzip | see below | 146.5 KB | 149.3 KB | 1,039 KB |

**The first script goal, 130 KB, was not reachable**: React and Next 16.5.3 alone are 130.6 KB (measured from the build). The goal is now at most 20 KB of our own on top.

## Reviews by agents who did not write the code

| Review | Result | Report |
| --- | --- | --- |
| Placement, stock, fees, renewals, double payments | 64 tests that try to break the rules; every fault found is fixed; they run on every change (`npm run test:review`) | #14 |
| Security | 54 pages, 62 actions, all routes: no access to staff or to another member's data. 8 faults, 7 fixed in #27, the last one (a login copied before log out) in work | evidence/security.md |
| Design against the original | Better on every page that could be compared; 77 posters sampled, all right. Lost small content is coming back | evidence/design-review.md |

## Found on the way

- **Only on the live address**: Cloudflare hid email addresses in our pages and added its own scripts. That broke the script on /faq and lowered best practices to 81.
  Fixed in the app (#23): pages say `no-transform`. Side effect: Cloudflare's automatic Web Analytics and bot check do not run on this site.
- The first certificate request ran before the DNS record existed and got stuck. A normal Caddy reload fixed it. Next time: DNS record first, then Caddy.
- GitHub's machines need about a minute for a whole journey, so those tests have more time there. The limit per step is the same.

## What this does not prove

- Real payments, real email and real USPS labels: switched off or not connected in the preview.
- A real phone, a real screen reader, a real label printer and a hardware scanner: not tried.
- Formats, sound and stock are starter data, marked "Preview data" in the staff area.
- Film data and pictures come from TMDB. Commercial use needs an agreement with TMDB.
