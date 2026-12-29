# Evidence

What was checked, how, and what came out. Failures and gaps are listed as they are. Dates are 2026.

## The server

| What | How | Result | Date |
| --- | --- | --- | --- |
| VM 3002 `choovie-rentals` | Made on nypmox32389 as in DEPLOY.md; restarted once after the setup | 4 cores, 8 GB, 40 GB; app, database and search healthy | Dec 26 |
| Closed doors | SSH with a password; the app port from another VM | Both refused. The app port answers only VM 216 | Dec 26 |
| Deploy kit, new version, with the server check | `deploy/test/full-flow.sh` in a container that acts as the VM | 53 of 53. A failed unit reached the staff area and went away after the repair. The message to Slack, Discord and ntfy is only tested with a stand-in | Dec 29 |
| Backup and restore | `deploy/backup.sh`, then `deploy/restore-test.sh` into an empty database | 27 tables, 449 rows, all equal | Dec 26 |
| Rollback | On the live server: 41021d5, back to 143adfb, forward again, with 110 visits meanwhile | About 5 s each way; 2 of 110 visits got an error (502) | Dec 26 |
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
| Pages in three browsers | Page tests on the live address in closed-off containers, 967dc03 | Chromium 93, Firefox 85, WebKit 83 passed, none failed | Dec 26 |
| The same at 699e910 | As above | Chromium 99, Firefox 91 passed; WebKit 85, and 4 only on the second try while this computer was overloaded | Dec 26 |
| Pages in three browsers, 63893f4 | As above | Chromium 101, Firefox 93, WebKit 91 passed, none failed | Dec 26 |
| Whole journey, 63893f4 | As above | Passed on desktop (21.7 s) and phone size (20.8 s); all 24 discs back on the shelf | Dec 26 |
| Whole journey, 642a03a (staff dashboard) | As above | Passed on desktop (17.4 s) and phone size (16.3 s); all discs back | Dec 26 |
| Whole journey, 174ae80 | As above | Passed on desktop (19.4 s) and phone size (20.4 s); all 24 discs back on the shelf | Dec 29 |
| Pages in Chromium, desktop and phone size, 174ae80 | As above | 109 passed, none failed | Dec 29 |
| New staff functions, 174ae80 | As staff on the live site: a title with a poster, $1.00 of a Stripe test payment sent back, two-step login up to the QR code | All worked. The title is removed again | Dec 29 |
| Server check | `watch.sh` on VM 3002, then the staff page Jobs | "All good" and "The server is fine" | Dec 29 |
| Staff pages, 642a03a | All ten pages opened with the staff login, 1440 px | Every page answers 200, nothing too wide, no errors in the browser | Dec 26 |
| Pages in three browsers, 642a03a | As above, with the new tests for Back and shared data | Chromium all passed. Firefox 100 passed, 1 failed: Back in a narrow window stood at the end of the list (fixed after this run, see below). WebKit 98 passed, 1 ran out of time; alone it passed in 17.5 s | Dec 26 |
| Pop-ups, cart, staff login | Chromium with real scrollbars, window 1000 x 640 | Whole trailer, no scrollbar; cart in the header; staff login opens the staff area; no errors | Dec 26 |
| Whole journey, one-step payment | As above, 699e910 | Passed on desktop (20.6 s) and phone size (20.7 s) | Dec 26 |
| Stripe test messages | `stripe_events` table after the test payments | `payment_intent.succeeded` received and accepted | Dec 26 |
| VM 216, all other sites, at the end | Same list of addresses | All answer as before; `gawa` is new and belongs to another project | Dec 26 |
| VM 216, all other sites | `deploy/caddy/check-sites.sh` before and after each reload | Same answers; only the choovie line changed | Dec 26 |

## Speed on the live address

Phone Lighthouse, median of 3, `npm run speed`, version 2b3c936 (home) and 642a03a (the other two). The original was measured the same way (docs/evidence/compare/baseline.md).

| | Goal | Home | Movies | A film | Original home |
| --- | --- | --- | --- | --- | --- |
| Performance | 95 | 100 | 100 | 100 | 68 |
| Accessibility | 100 | 100 | 100 | 100 | 83 |
| Best practices | 100 | 100 | 100 | 100 | 58 |
| Main content visible (LCP) | 1.8 s | 1.28 s | 1.21 s | 1.13 s | 3.64 s |
| Blocked time | 150 ms | 49 ms | 48 ms | 32 ms | |
| Script, gzip | see below | 147.0 KB | 149.2 KB | 149.2 KB | 1,039 KB |

Layout shift: 0 on all three (goal 0.02). Side by side with the original and the first team's version: evidence/compare/side-by-side.

**The first script goal, 130 KB, was not reachable**: React and Next 16.5.3 alone are 130.6 KB (measured from the build). The goal is now at most 20 KB of our own on top.

## Reviews by agents who did not write the code

| Review | Result | Report |
| --- | --- | --- |
| Placement, stock, fees, renewals, double payments | 64 tests that try to break the rules; every fault found is fixed; they run on every change (`npm run test:review`) | #14 |
| Security | 54 pages, 62 actions, all routes: no access to staff or to another member's data. 8 faults, all fixed (#27, #33) | evidence/security.md |
| Design against the original | Better on every page that could be compared; 77 posters sampled, all right. Lost small content is back | evidence/design-review.md |
| Accessibility | 13 faults, all fixed (#37, #41). Font sizes are still in px. No real screen reader was used | evidence/accessibility.md |
| The member's journey | Faults fixed in #35 and #42: format choice, one-step payment, one bank check | evidence/journey-review.md |
| The finished site with fresh eyes | Better than the original in all but the number of films (590 titles against 3,000 movies). Faults fixed in #45 | evidence/final-look.md |
| Money, rules and access, second look | 8 faults, one high (money taken without a plan after a late yes at the bank). Fixed in #43, each with a test that failed before | evidence/security.md |

## Checks before a merge

GitHub starts no checks since the afternoon of December 26 ("recent account payments have failed or your spending limit needs to be
increased"). That is a billing matter for the owner. Until then `scripts/dev/check-all.sh <PR numbers>` runs the same seven checks on this
computer; the result is noted in each pull request. Red marks on GitHub that appear after a few seconds mean only this.

## Moving between pages

From the click to the new heading, slowed down to a weak phone on fast 4G. This computer was busy, so one value can be off by about 100 ms.
Details: evidence/lane-b/smooth.md (#46).

| | Desktop before | after | Phone before | after |
| --- | --- | --- | --- | --- |
| Home to Movies | 1,027 ms | 622 ms | 1,153 ms | 348 ms |
| Movies to a film | 879 ms | 615 ms | 699 ms | 651 ms |
| Film to Shows | 1,001 ms | 502 ms | 925 ms | 501 ms |
| Sort | 746 ms | 473 ms | 650 ms | 504 ms |
| Search | 562 ms | 459 ms | 473 ms | 504 ms |
| Queue | 470 ms | 431 ms | 457 ms | 452 ms |
| Back | 253 ms | 265 ms | 179 ms | 215 ms |

Search on the phone, the queue and Back did not get faster. A page also no longer glides to its top for about 0.6 s.

## Found on the way

- **Back in a narrow Firefox window** went to the end of a long list. Firefox moved the page by itself on top of the restored place. One line of
  CSS stops it; `e2e/cache.spec.ts` checks it in all browsers.
- **The owner found two scrollbars and a cut video in the trailer pop-up.** Our pictures missed it: browsers without a window draw no
  scrollbars. A new check measures it on every page and state. It found 13 places before the fix, none after (#44).
- **#44 went live with a crowded header**: between 1300 and 1480 px "Movie Queue" touched the cart and "Log in" was cut. Seen in a picture of
  the live site, because the tests only looked at each link's outer box. The new check looks at the words themselves (#47).
- Two changes that were right alone hid every normal return from the staff lists when put together. The combined check caught it before it
  went live (#39).

- **Only on the live address**: Cloudflare hid email addresses in our pages and added its own scripts. That broke the script on /faq and lowered best practices to 81.
  Fixed in the app (#23): pages say `no-transform`. Side effect: Cloudflare's automatic Web Analytics and bot check do not run on this site.
- The first certificate request ran before the DNS record existed and got stuck. A normal Caddy reload fixed it. Next time: DNS record first, then Caddy.
- GitHub's machines need about a minute for a whole journey, so those tests have more time there. The limit per step is the same.

## What this does not prove

- Real payments, real email and real USPS labels: switched off or not connected in the preview.
- A real phone, a real screen reader, a real label printer and a hardware scanner: not tried.
- Formats, sound and stock are starter data, marked "Preview data" in the staff area.
- Film data and pictures come from TMDB. Commercial use needs an agreement with TMDB.
