# Plan: Choovie Rentals, rebuilt

End goal: `https://choovie.talasoraprime.com`, every Choovie workflow working end to end, better looking and faster than the original.

Decision: **improve the team's repo, don't start over.** On 2026-12-26 its typecheck, build and all tests passed (253 UI, 61
account/cart/queue, 4 framework). Its login, queue, cart, checkout and Stripe test code are worth keeping. The visual layer, catalog
data, staff side and return rules are what need building. The untouched original is the tag `original-forgejo-staging`.

Read next: `WORKFLOW.md` (rules), `DESIGN.md` (look), `DEPLOY.md` (servers).

## Wave 0: foundation (one agent, everything else waits)

- Update dependencies with known security holes: `next` 16.3.8 (critical, fixed in 16.5.3), nodemailer, next-auth/@auth/core, axios, follow-redirects.
- Schema and migrations for all lanes at once, so lanes never edit the schema in parallel: title details (sound, label, director, cast, trailer,
  poster, backdrop, external ids, season/disc), physical disc copies with codes, orders -> boxes -> tracking -> delivery -> return, replacement cost,
  fees, discount codes, email outbox, staff role, audit log. `rental_orders` has a check that forbids `shipped = true`: replace it.
- One catalog source: Postgres, with Typesense as the search index. Remove the hard-coded arrays from pages.
- Design tokens and shared parts: poster, title card, format mark, button, field, dialog, sheet, toast, box meter. One styleguide page.
- Agree on types and function names between lanes in `docs/CONTRACTS.md`.

## Wave 1: lanes in parallel (each in its own worktree, each owns its files)

| Lane | Owns | Done when |
| --- | --- | --- |
| A Catalog and posters | `src/lib/catalog*`, `src/lib/search*`, `scripts/`, poster pipeline | At least 300 real titles incl. TV discs, every one with its correct poster; repeatable import; search handles typos and all filters |
| B Public pages | home, movies, shows, coming soon, title page, header, footer | Matches DESIGN.md at 390, 768, 1440; all filter, sort and view states live in the URL |
| C Member | register, login, reset, account, subscribe, 20off, queue, cart, checkout | Full journey in WORKFLOW.md, including box filling and the "waiting for order 2" state |
| D Staff and rules | `/staff`, shipments, returns, disc codes, discount codes, fees, scheduled jobs, emails | Pack, ship, deliver, check in; day 16/21/28/60 rules proven with a fake clock; every charge emailed first |
| E Content | FAQ, terms, privacy, all wording, SEO, errors | Matches WORKFLOW.md; no invented claims; no old late-fee copy |
| F Platform | Dockerfile, compose, CI, VM scripts, backup, health, headers, rate limits | Clean VM to running site with one command; rollback and restore tried |

## Wave 2: put together

Merge one lane at a time with all checks green. Then fresh reviewers who did not write the code: security (access control on every API, staff
role, payment replay, open redirects), member journey, design against the original, accessibility, speed. Fix, then review again.

## Wave 3: deploy and prove

Follow DEPLOY.md, then test on the real address: Playwright on Chromium, WebKit and Firefox, desktop and phone size.

## Done means all of this, with evidence in `docs/EVIDENCE.md`

- [ ] A new visitor can subscribe (test card), fill the queue, place order 1, see it waiting, place order 2, and see one box
- [ ] Staff pack it by disc code, ship, mark delivered, check it back in; the member's next box opens
- [ ] Return rules, stock limits and plan limits hold, also with two requests at the same moment
- [ ] No placeholder poster, invented title or "sample" text anywhere
- [ ] Speed and accessibility budgets in DESIGN.md met on the live address
- [ ] All old URLs work; all other sites on VM 216 still answer as before
- [ ] Backup made and restored once; rollback tried
- [ ] Side-by-side screenshots: original, team version, new

## Needed from the owner (work continues without them)

| What | Until then |
| --- | --- |
| Cloudflare sign-in in Chrome (Fely profile) | Everything except the public address |
| TMDB API key (posters and film data) | Posters already in the repo; importer built and tested |
| Stripe **test** keys | Built-in test gateway; checkout says payments are not connected |
| Choovie's own product export (CSV) | Our starter catalog. Its robots.txt blocks AI bots, so its catalog is not scraped |
