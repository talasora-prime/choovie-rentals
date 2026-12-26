# Comparison: original, first team, new

Measured on 2026-12-26 by lane J. How to repeat it: [README.md](README.md). Every single run: [baseline.json](baseline.json).
Pictures: [side-by-side/](side-by-side/). What a member can do on the original: [parity.md](parity.md).

**"New" is not the new design yet.** It is `main` at f3c2d5f, where home, movies and title are still the first team's pages with new type.
So the new column is a starting point, not proof. Run the command again when the public pages are merged, and again on the live address.

## In short

- **Both our versions are much faster on a phone than the original**: performance 96 to 100 against 67 to 74, blocked time under 40 ms against 0.8 to 1.2 s,
  about 160 KB of JavaScript against 1.0 to 1.4 MB. On a desktop there is little to feel: the original has 90 to 100 there.
- **Accessibility**: 100 in Lighthouse against 78 to 89. axe finds faults on all six pages of the original, and one on our login page (touch target too small).
- **The original is better in bytes**: it sends about half of ours or less, 1.5 to 1.9 MB against 3.6 to 3.9 MB. Its pictures are 140 to 460 KB, ours 3.3 to 3.5 MB:
  posters are sent in full size, for example `titles/eddington.jpg` with 1.2 MB. The simulated numbers hide most of this; a member on mobile data pays for it.
- **The original is better in substance**: over 3,000 movies (its own words, 173 pages) with real posters, against 24 movies, many of them coloured rectangles. It explains
  the box and the 21-day return on the first page. Our home page still says "No late fees", which `docs/WORKFLOW.md` calls wrong.
- **Budgets missed by the new column on a phone**: LCP of home (2.71 s, budget 1.8) and best practices of the title page (96, budget 100). JavaScript is 156 to 169 KB
  counted this way; see the limits below before holding it against the 130 KB.

## Limits: read this before quoting a number

- **Our two versions ran on this machine, the original over the internet.** Lighthouse simulates the same slow line for all, but not the distance to the server, a cache in front of it, or real load.
  Server answers of 12 to 27 ms will not stay that low on the live address. Only a run against that address is a fair race.
- **One run for the original, three for ours.** A single run can be off by several points. The gap on a phone is far larger than that; desktop differences of a few points mean nothing.
- **Other agents used the machine at the same time** (load 12 to 30 on 48 cores). The three runs of each page differ by at most one point.
- **The original does more**: more titles, robot protection, statistics and shop scripts. Part of its weight pays for that.
- **JavaScript here is every script the page fetched**, also those for the next pages. `npm run speed` counts only the scripts named in the first HTML, which is
  what the budget means, so its number is lower. Use that one to judge the 130 KB.
- **INP cannot be measured this way**: it needs real use. TBT is the nearest number.
- **390 px pictures** come from a narrow window, not a real phone. The Lighthouse phone numbers do use a phone setting.
- **One replaced picture**: the original's title page at 1440 px was taken before its poster had faded in. The sheet uses the project's picture of the same day,
  `docs/evidence/original/title-1440.webp`, one screen high. The script now waits for such pictures. axe may have missed that poster at 1440 px.
- axe finds only part of all accessibility faults. "None" does not mean the page is accessible.

## Title addresses

Of the 20 title links on the original's home page, 9 have the same address in `data/catalog/titles.json`. The other 11 do not, and at least the TV discs we do have
use other names: `/product/fallout-season-two-disc-1/` is `fallout-s2-d1` here, and `/product/one-battler-after-another/` (their spelling) is `one-battle-after-another`.
Those old links end in "not found" until someone adds redirects. A list of all old addresses should come from Choovie's own export, not from their site.

## Method

- **Three sites, the same pages**: home, movies, the title page of Made (2001), which exists on all three. Pictures and axe also for subscribe, FAQ and login.
- **Speed**: Lighthouse with its standard phone (slow 4G, processor slowed 4 times) and desktop settings, simulated throttling, fresh Chromium per run, one page
  at a time, median of 3 for each number on its own. The original got **one** run per page and size, because it is not ours and blocks AI crawlers.
- **Bytes** are what travels, compressed. JavaScript counts every script, also from other companies. Pictures below the first screen load only when needed.
- **Server answer** is the real time to the first answer, without the simulated slow network.
- **Pictures**: one load per page at 1440 x 900, then the same page at 390 x 844; the first two screens, with animations off.
- **Accessibility faults**: axe with the WCAG 2.2 A and AA rules on that same load.
- **The original** was opened like a visitor: twelve page loads in total (six for pictures, six for Lighthouse), one at a time with pauses. No login, nothing
  sent, no catalog copied, no block met or avoided.

<!-- numbers: written by npm run compare -->

## What was measured

| Site | Address | Measured (UTC) | Runs | Lighthouse, Chrome | Load of the machine | What it is |
| --- | --- | --- | --- | --- | --- | --- |
| Original | https://www.choovierentals.com | 2026-12-26 07:40 | 1 | 13.9.1, 161.0.0.0 | 17.9 to 15.5 on 48 cores | Live WordPress and WooCommerce shop, over the internet |
| First team | http://127.0.0.1:55610 | 2026-12-26 07:35 | 3 | 13.9.1, 161.0.0.0 | 30.5 to 12.2 on 48 cores | Tag original-forgejo-staging (c473e7c), production build on this machine |
| New | http://127.0.0.1:3110 | 2026-12-26 07:38 | 3 | 13.9.1, 161.0.0.0 | 12.2 to 17.9 on 48 cores | main at f3c2d5f, production build on this machine. The new public pages were not merged yet |

## Speed

### Phone

| Page and number | Original | First team | New | Budget |
| --- | --- | --- | --- | --- |
| home: Performance | 68 | 97 | 96 | >= 95 |
| home: Accessibility | 83 | 100 | 100 | 100 |
| home: Best practices | 58 | 96 | 100 | 100 |
| home: LCP | 3.64 s | 2.63 s | 2.71 s | < 1.8 s |
| home: CLS | 0.002 | 0 | 0 | < 0.02 |
| home: TBT | 828 ms | 28 ms | 29 ms |  |
| home: All bytes | 1,469 KB | 4,044 KB | 3,808 KB |  |
| home: JavaScript | 1,039 KB | 151 KB | 156 KB | < 130 KB |
| home: Pictures | 185 KB | 3,743 KB | 3,527 KB |  |
| home: Requests | 98 | 37 | 36 |  |
| home: Server answer | 162 ms | 25 ms | 27 ms |  |
| movies: Performance | 74 | 100 | 100 | >= 95 |
| movies: Accessibility | 78 | 100 | 100 | 100 |
| movies: Best practices | 58 | 100 | 100 | 100 |
| movies: LCP | 2.20 s | 0.93 s | 1.08 s | < 1.8 s |
| movies: CLS | 0.001 | 0 | 0 | < 0.02 |
| movies: TBT | 969 ms | 19 ms | 38 ms |  |
| movies: All bytes | 1,644 KB | 3,610 KB | 3,615 KB |  |
| movies: JavaScript | 1,097 KB | 158 KB | 169 KB | < 130 KB |
| movies: Pictures | 282 KB | 3,295 KB | 3,301 KB |  |
| movies: Requests | 101 | 33 | 40 |  |
| movies: Server answer | 202 ms | 19 ms | 20 ms |  |
| title: Performance | 67 | 100 | 100 | >= 95 |
| title: Accessibility | 88 | 100 | 100 | 100 |
| title: Best practices | 58 | 96 | 96 | 100 |
| title: LCP | 2.06 s | 0.78 s | 0.94 s | < 1.8 s |
| title: CLS | 0 | 0 | 0 | < 0.02 |
| title: TBT | 1214 ms | 19 ms | 29 ms |  |
| title: All bytes | 1,800 KB | 3,593 KB | 3,588 KB |  |
| title: JavaScript | 1,395 KB | 150 KB | 160 KB | < 130 KB |
| title: Pictures | 140 KB | 3,295 KB | 3,301 KB |  |
| title: Requests | 120 | 30 | 33 |  |
| title: Server answer | 27 ms | 13 ms | 16 ms |  |

### Desktop

| Page and number | Original | First team | New |
| --- | --- | --- | --- |
| home: Performance | 100 | 100 | 100 |
| home: Accessibility | 84 | 100 | 100 |
| home: Best practices | 58 | 96 | 100 |
| home: LCP | 0.69 s | 0.53 s | 0.56 s |
| home: CLS | 0.011 | 0 | 0 |
| home: TBT | 20 ms | 0 ms | 0 ms |
| home: All bytes | 1,459 KB | 4,063 KB | 3,880 KB |
| home: JavaScript | 1,046 KB | 151 KB | 184 KB |
| home: Pictures | 169 KB | 3,743 KB | 3,527 KB |
| home: Requests | 100 | 55 | 62 |
| home: Server answer | 328 ms | 20 ms | 20 ms |
| movies: Performance | 100 | 100 | 99 |
| movies: Accessibility | 79 | 100 | 100 |
| movies: Best practices | 58 | 100 | 100 |
| movies: LCP | 0.49 s | 0.25 s | 0.96 s |
| movies: CLS | 0.005 | 0 | 0 |
| movies: TBT | 17 ms | 0 ms | 0 ms |
| movies: All bytes | 1,832 KB | 3,628 KB | 3,673 KB |
| movies: JavaScript | 1,104 KB | 158 KB | 189 KB |
| movies: Pictures | 464 KB | 3,295 KB | 3,301 KB |
| movies: Requests | 105 | 48 | 60 |
| movies: Server answer | 152 ms | 20 ms | 25 ms |
| title: Performance | 90 | 99 | 99 |
| title: Accessibility | 89 | 100 | 100 |
| title: Best practices | 58 | 96 | 96 |
| title: LCP | 1.28 s | 0.89 s | 0.92 s |
| title: CLS | 0.002 | 0 | 0 |
| title: TBT | 59 ms | 0 ms | 0 ms |
| title: All bytes | 1,869 KB | 3,608 KB | 3,650 KB |
| title: JavaScript | 1,400 KB | 150 KB | 188 KB |
| title: Pictures | 205 KB | 3,295 KB | 3,301 KB |
| title: Requests | 123 | 42 | 53 |
| title: Server answer | 19 ms | 12 ms | 12 ms |

## Accessibility rules broken, found by axe (WCAG 2.2 A and AA)

| Page | Original | First team | New |
| --- | --- | --- | --- |
| home, 390 px | 4 (43 elements) | none | none |
| home, 1440 px | 4 (43 elements) | none | none |
| movies, 390 px | 5 (43 elements) | none | none |
| movies, 1440 px | 5 (44 elements) | none | none |
| title, 390 px | 3 (15 elements) | none | none |
| title, 1440 px | 3 (15 elements) | none | none |
| subscribe, 390 px | 1 (2 elements) | none | none |
| subscribe, 1440 px | 1 (2 elements) | none | none |
| faq, 390 px | 1 (2 elements) | none | none |
| faq, 1440 px | 1 (2 elements) | none | none |
| login, 390 px | 3 (5 elements) | 1 (1 elements) | 1 (1 elements) |
| login, 1440 px | 3 (5 elements) | 1 (1 elements) | 1 (1 elements) |

## Where the original has the better number than the new site

- home, phone: All bytes 1,469 KB, against 3,808 KB
- home, phone: Pictures 185 KB, against 3,527 KB
- movies, phone: All bytes 1,644 KB, against 3,615 KB
- movies, phone: Pictures 282 KB, against 3,301 KB
- title, phone: All bytes 1,800 KB, against 3,588 KB
- title, phone: Pictures 140 KB, against 3,301 KB
- home, desktop: All bytes 1,459 KB, against 3,880 KB
- home, desktop: Pictures 169 KB, against 3,527 KB
- movies, desktop: Performance 100, against 99
- movies, desktop: LCP 0.49 s, against 0.96 s
- movies, desktop: All bytes 1,832 KB, against 3,673 KB
- movies, desktop: Pictures 464 KB, against 3,301 KB
- title, desktop: All bytes 1,869 KB, against 3,650 KB
- title, desktop: Pictures 205 KB, against 3,301 KB

## Where the original has the better number than the first team

- home, phone: All bytes 1,469 KB, against 4,044 KB
- home, phone: Pictures 185 KB, against 3,743 KB
- movies, phone: All bytes 1,644 KB, against 3,610 KB
- movies, phone: Pictures 282 KB, against 3,295 KB
- title, phone: All bytes 1,800 KB, against 3,593 KB
- title, phone: Pictures 140 KB, against 3,295 KB
- home, desktop: All bytes 1,459 KB, against 4,063 KB
- home, desktop: Pictures 169 KB, against 3,743 KB
- movies, desktop: All bytes 1,832 KB, against 3,628 KB
- movies, desktop: Pictures 464 KB, against 3,295 KB
- title, desktop: All bytes 1,869 KB, against 3,608 KB
- title, desktop: Pictures 205 KB, against 3,295 KB

<!-- /numbers -->
