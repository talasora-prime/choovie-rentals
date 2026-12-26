# Moves between pages, before and after

`npm run moves -- http://127.0.0.1:3102 5`: Chromium, CPU four times slower, "Fast 4G", production build, milliseconds from the click until the
new heading and the first poster stand. Before: `main` at 699e910, median of 3. After: this branch, median of 5. The computer was busy with other work
both times (load 40 to 60 on 48 cores), so single values move by about 100 ms.

| Move | Desktop heading | Desktop poster | Phone heading | Phone poster |
| --- | --- | --- | --- | --- |
| Home to Movies | 1027 → 622 | 1027 → 622 | 1153 → 348 | 1153 → 348 |
| Movies to a title | 879 → 615 | 879 → 666 | 699 → 651 | 699 → 651 |
| Back to Movies | 253 → 265 | 253 → 265 | 179 → 215 | 179 → 215 |
| The next title | 378 → 246 | 378 → 336 | 425 → 353 | 451 → 455 |
| Title to Shows | 1001 → 502 | 1001 → 578 | 925 → 501 | 925 → 604 |
| Sort | 746 → 473 | 746 → 511 | 650 → 504 | 650 → 555 |
| Filter | 516 → 377 | 516 → 377 | 445 → 354 | 445 → 354 |
| Search | 562 → 459 | 682 → 586 | 473 → 504 | 600 → 617 |
| Results to the queue | 470 → 431 | 470 → 431 | 457 → 452 | 457 → 452 |

Back measures the first picture of the list. What visitors saw before was longer: the page then glided to its old place for about 700 ms, and
each new page glided to its top for about 560 ms. Now both stand at once.

The live site before (same script, median of 3): home to Movies 1014 and 1006, Movies to a title 609 and 733, title to Shows 1004 and 963.

Page requests of one view, for the page and pages fetched ahead: home 3 → 1, plus Movies once in a quiet moment; `/subscribe` 10 → 1.

## Headers, live site before this change

| What | Cache-Control | Cloudflare | First byte |
| --- | --- | --- | --- |
| HTML, all pages | `private, no-cache, no-store` | not kept | 64 to 206 ms |
| JS, CSS, fonts | one year, immutable | HIT from the second request | 54 to 78 ms |
| Posters | one year, immutable | HIT | 58 to 62 ms |
| Logo | one day | HIT | 65 ms |
| `/api/search` | `public, max-age=10, s-maxage=15` | not kept | 65 ms |

Files were right already. Changed: a public page for somebody without a login is `private, no-cache`, so the browser may keep it for Back. Everything else stays `no-store`.
