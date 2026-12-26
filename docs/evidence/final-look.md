# Final look, December 26, 2026

Is it true on the finished site: the best and fastest UI, the best looks, real posters, everything easy to understand,
and everything the original has, only better? Looked at by someone who wrote none of it, as a first-time customer and as a designer.

**Verdict: yes, it is clearly better than the original.** Films come first, the shop is fast, and nobody has to learn the box and
two-order rule before they can start. No public page is broken at the four sizes. There was one real fault on the way of a new member and
several on the staff's phone pages; they are fixed here. "Best of all shops" can't be proven, so this page compares with the original only.

## What was looked at

- **Public pages and search:** the live preview, 390x844, 768x1024, 1440x900 and 1920x1080. Main pages in Chromium, Firefox and WebKit.
- **Member and staff pages:** a local build with the clock at March 10, 2027: 13 account states and all staff pages.
- **Low and zoomed windows with visible scrollbars:** 1280x640, 1000x560 and 844x390, after the owner found the cut trailer.
- **Jobs done as a person, phone and desktop:** find a film with a typo, take a whole season, compare plans, sign up, pay (preview payment),
  fill order 1, change a format, place both orders, open pause and cancel, report a damaged disc.
- **Staff jobs:** pack, scan a wrong disc, one disc missing, ship, mark several boxes delivered, check in 11 of 12 discs.

## Faults, most important first

| # | Fault | Rating | State |
| --- | --- | --- | --- |
| 1 | Discs picked before login: after paying, the box on the welcome page showed blank blocks "In your queue" instead of the covers | must | Fixed |
| 2 | Trailer, damage, pause, cancel and large poster in a low window: two scrollbars, video cut | must | In `lead/popups`, not here |
| 3 | Staff on a phone: "Day 62, overdue" lost "overdue", "Shipped" lost its end, a member's plan was cut | must | Fixed |
| 4 | Staff had no "Log out", and on a phone no way to the shop | must | Fixed |
| 5 | Staff on a phone: the heading "Jobs" broke into "Jo / bs", the logo stood out of line, a thick scrollbar lay under the menu | should | Fixed |
| 6 | Opening another page glided up from the old place for about 0.4 s. It felt slow | should | Fixed |
| 7 | "Add all discs" when logged out led to a login page that didn't say the pick is kept | should | Fixed |
| 8 | Plans said a season's discs are added "one by one", but there is a button for the whole season | should | Fixed |
| 9 | Staff read "CH-… is marked as lost" before they had confirmed it | should | Fixed |
| 10 | Queue: "Season 1, disc 1" stood under the format button, away from its title | should | Fixed |
| 11 | "Add all 4 discs" in two lines on a phone; one lone poster in the last row; damage form narrower than its pop-up; "Facts from: repo" | should | Fixed |
| 12 | With the keyboard, about once in ten times the focus fell back to the top of the page after "Add all discs" or Undo (slow computer) | should | Fixed |
| 13 | The footer had no way to write to us | should | In `lead/popups`, not here |

![Welcome page after paying, before and after](final-look/welcome-before-after.webp)
![Staff on a phone, before, after, and with Log out](final-look/staff-phone-before-after.webp)

A list page now holds 40 titles, not 36, so the last row is full with 2, 4 and 5 columns.
In the low windows no page scrolls sideways, and outside the pop-ups nothing has two scrollbars.

## Compared with the original

| | Original | Now |
| --- | --- | --- |
| First screen | A stock photo of a couple, no film | Real covers on a shelf, one sentence, one button with the price |
| TV seasons | One entry for each disc | One entry for a season, with a button for all its discs |
| Formats | Must be chosen before every add | The plus takes your last format, one tap changes it |
| Two orders, one box | Explained in text | You see the box fill, from the plan page to the queue |
| Phone speed | Lighthouse 67 to 74, about 1.0 to 1.4 MB of script | Home 100, 146 KB of script |
| Accessibility | Lighthouse 78 to 89 | Lighthouse 100 on home, the axe tests pass on every page |

The original's numbers are from [compare/baseline.md](compare/baseline.md), measured over the internet; ours on this computer. Its pages behind the login were never seen,
so nothing is claimed about them.

**Not better, or the same:**

- **The choice of films.** The original says it has over 3,000 movies. The preview has 494 movies. The rest has to come from Choovie's own export.
- Stock, copies and some disc facts here are marked as preview data.
- The original's footer has a "back to top" link. Ours has none.
- The rules themselves (two orders, one box) still need a minute to learn.

![Home, 1440](final-look/home-1440.webp)
![Movies in a low window](final-look/low-window-1000x560.webp)

## Speed

Home on a phone, Lighthouse, middle of 3 runs, local build: performance 100, largest picture after 1.70 s (budget 1.8 s),
no layout shift, 146 KB of script (budget 151 KB). The budget is tight: the next addition to every page must be small.

## Taste, not changed

- Title page at 768 px: the right half beside the cover is empty.
- An empty order or checkout is very bare on a wide screen. A search with one result too, and "Sort by" shows with no results.
- The message with "Undo" stays 6 seconds and can cover a field when you go to checkout quickly.
- "Report a damaged disc" is only on Orders, not on Overview.
- The discs in a placed box are sorted by name, not in the order of your queue.
- The Interstellar cover is a real but unusual design; the white streak in its title looks like a fault.
- Staff on a phone: "disc / 1" breaks into two lines in a few lists.

## Not checked

Member and staff pages were seen at 390 and 1440 px, not at 768 and 1920. A real phone, a screen reader, a real payment, real email, USPS and the label printer. The live site was only looked at and searched.
