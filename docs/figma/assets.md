# Choovie Figma asset manifest

Local files only. No Figma URL is used at runtime. Crops use the generated image offsets from `/tmp/choovie-figma-context`, scaled to the downloaded sheet. Library catalog files were not changed.

## Logo

| File | Source | Crop | Size |
| --- | --- | --- | --- |
| `public/figma/choovie-logo.png` | Homepage desktop `Choovie / Original logo`, node `I472:4153;459:1835`, asset `ad4ba725-08f1-45b1-b4a0-59c687d30360` | Full canvas 2000×2000. Opaque wordmark bbox x 61–1908, y 809–1146, plus 8px padding. | 1864×354 PNG |

Figma displays this wordmark in a 190×52.25 window with the image shifted `top: -127.27%` and `height: 363.64%`. The exported file is the trimmed wordmark, not that window.

## Hero

| File | Source | Crop | Size |
| --- | --- | --- | --- |
| `public/figma/hero.webp` | Homepage `Couple enjoying a movie`, node `71:1547` | Downloaded MCP asset is a baked homepage render (header, headline, photo), 1662×946, not the original photograph. Kept the photograph only: source x 640–1662, y 100–940. | 1400×1151 WebP |

The same baked render is returned for the mobile hero URL. The full-page screenshot was not used as the hero. A clean original photograph was not separately exported. Limitation: this is a crop of the baked render, so it is the couple photograph without UI chrome, not a fresh camera original.

Placed in Figma at 1490×848, offset left −520 and top −84 inside the 970×570 photo window (node `71:1546`).

## Featured movies

One sheet, node artwork `71:1584` and siblings, asset `48eb2a4f-fd95-4cf2-98b5-818c3c1e0875`, 1670×943. Figma image box is 1628.5×919.5. Poster window is 196×294. Scale ≈ 1.0255. Each file is 392×588 WebP.

| Title | Node | Figma left, top | Source crop x, y, w, h | File |
| --- | --- | --- | --- | --- |
| Project Hail Mary | 71:1584 | −141.2, −296.9 | 145, 304, 201, 302 | `posters/project-hail-mary.webp` |
| Hoppers | 71:1588 | −371.8, −296.9 | 381, 304, 201, 302 | `posters/hoppers.webp` |
| Avatar: Fire and Ash | 71:1592 | −599.5, −296.9 | 615, 304, 201, 302 | `posters/avatar-fire-and-ash.webp` |
| Zootopia 2 | 71:1596 | −827.2, −296.9 | 848, 304, 201, 302 | `posters/zootopia-2.webp` |
| Predator: Badlands | 71:1600 | −1054.9, −296.9 | 1082, 304, 201, 302 | `posters/predator-badlands.webp` |
| Wicked: For Good | 71:1604 | −1282.6, −296.9 | 1315, 304, 201, 302 | `posters/wicked-for-good.webp` |
| The SpongeBob Movie: Search for SquarePants | 71:1609 | −141.2, −622.6 | 145, 639, 201, 302 | `posters/spongebob-search-for-squarepants.webp` |
| Now You See Me: Now You Don’t | 71:1613 | −371.8, −622.6 | 381, 639, 201, 302 | `posters/now-you-see-me-now-you-dont.webp` |
| TRON: Ares | 71:1617 | −599.5, −622.6 | 615, 639, 201, 302 | `posters/tron-ares.webp` |
| One Battle After Another | 71:1621 | −827.2, −622.6 | 848, 639, 201, 302 | `posters/one-battle-after-another.webp` |
| The Fantastic Four: First Steps | 71:1625 | −1054.9, −622.6 | 1082, 639, 201, 302 | `posters/fantastic-four-first-steps.webp` |
| Mission: Impossible – The Final Reckoning | 71:1629 | −1282.6, −622.6 | 1315, 639, 201, 302 | `posters/mission-impossible-final-reckoning.webp` |

Sheet order matches the visible posters. No title is paired with another title's crop.

## Featured shows

One sheet, node `71:1645` and siblings, asset `452b3946-abcc-4520-863d-853985d81252`, 1675×937. Figma image box is 864.1×483.3. Tile window is 104×156. Scale ≈ 1.938. Each file is 312×468 WebP.

| Title | Subtitle | Node | Figma left, top | Source crop x, y, w, h | File |
| --- | --- | --- | --- | --- | --- |
| Fallout | Season 2 | 71:1645 | −74.94, −140.7 | 145, 273, 202, 302 | `shows/fallout.webp` |
| Cobra Kai | The final season | 71:1654 | −195.8, −140.7 | 380, 273, 202, 302 | `shows/cobra-kai.webp` |
| IT: Welcome to Derry | Season 1 | 71:1663 | −318.1, −140.7 | 617, 273, 202, 302 | `shows/it-welcome-to-derry.webp` |
| Downton Abbey | The Grand Finale | 71:1672 | −438.9, −140.7 | 851, 273, 202, 302 | `shows/downton-abbey.webp` |
| Curb Your Enthusiasm | The complete series | 71:1682 | −559.8, −140.7 | 1085, 273, 202, 302 | `shows/curb-your-enthusiasm.webp` |
| The Girlfriend | Season 1 | 71:1691 | −680.6, −140.7 | 1319, 273, 202, 302 | `shows/the-girlfriend.webp` |
| The Last of Us | Season 2 | 71:1700 | −74.94, −313.5 | 145, 608, 202, 302 | `shows/the-last-of-us.webp` |
| The Mandalorian | Season 3 | 71:1709 | −195.8, −313.5 | 380, 608, 202, 302 | `shows/the-mandalorian.webp` |

## Named catalog and auth posters

These are not on the homepage sheet. Each file is the full downloaded poster, resized to 400×600 WebP. Copies also live at `public/auth/posters/` for the login showcase.

| Title | Source | File |
| --- | --- | --- |
| Made | Detail selected poster node `1711:43221`, asset `e2587a11-4d29-480f-8477-0756b9858a2f`, original 800×1200, shipped 400×600. Login overlay `90c46c8f` (1307×1961) is the same poster and was not shipped. Wide login slice `1865b99f` (512×286, `left: -84.26%`, width 268.52%) was not used. | `posters/made.webp` |
| Johnny Mnemonic | Login overlay `d2a67bfb-f0a5-4d43-9cf6-0a467d0bfdac`, 1307×1961. Wide login slice `c54442d2` is a 512×286 crop (`left: -84.26%`, width 268.52%) and was not used as the poster. | `posters/johnny-mnemonic.webp` |
| A Brighter Summer Day | Login overlay `7d48d489-edde-4b6d-af9d-e8eff9f04f8d`, 1307×1961. Wide slice `f138408c` (512×318, `left: -70.75%`, width 241.49%) was not used as the poster. | `posters/a-brighter-summer-day.webp` |

`posterForTitle(name, year?)` matches these names and the featured titles only, after Unicode normalize, apostrophe/dash folding, and case fold. A positive `year` is checked only when that title's mapping records a verified source year. Made's crop is the detail poster labeled Made (2001) (node `1711:43221`); `posterForTitle("Made", 2001)` returns it, and a different positive year such as the sample catalog's 2026 does not. Name-only `posterForTitle("Made")` still returns the crop. Other exports have no verified year in the source frames, so they stay name-only and are not assigned one. Sample catalog names Night Harbor, Paper Moons, The Long Field, Signal, and Glasshouse have no Figma art and stay the missing-poster state.

## FAQ insets

Desktop FAQ answer, node `71:1745`.

| File | Source | Window | Image box | Source crop | Size |
| --- | --- | --- | --- | --- | --- |
| `faq/account-controls.webp` | `3d6bb456`, 1663×760, node `71:1747` | 414×125 | 1017×464.8 at left −84.6, top −336.6 | 138, 550, 677, 204 | 828×250 |
| `faq/account-dates.webp` | `8cc0fc74`, 1659×934, node `71:1749` | 414×54 | 1017×572.6 at left −84.6, top −57.6 | 138, 94, 675, 88 | 828×108 |

These are account UI screenshots used as FAQ illustrations, not posters.

## Fonts

Latin variable woff2 from `fonts.gstatic.com` (Google Fonts CSS, woff2 user agent). Not modified.

| File | Source | Weight axis | Bytes |
| --- | --- | --- | --- |
| `public/figma/fonts/sora-latin.woff2` | `s/sora/v17/xMQbuFFYT72XzQUpDg.woff2` | 100–800 | 33652 |
| `public/figma/fonts/libre-franklin-latin.woff2` | `s/librefranklin/v20/jizDREVItHgc8qDIbSTKq4XkRiUf2zc.woff2` | 100–900 | 29292 |
| `public/figma/fonts/inter-latin.woff2` | `s/inter/v20/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1ZL7.woff2` | 100–900 | 48256 |

Unicode range is the Google latin subset (`U+0000-00FF` plus the usual Latin-1 extras). Non-latin subsets were not downloaded.

## Not shipped

Header, footer, search, and social icons stay with the shell owner. No full-page screenshot is used as a poster or hero. Unused MCP icon URLs were not saved.
