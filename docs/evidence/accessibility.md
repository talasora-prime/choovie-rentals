# Accessibility review

2026-12-26, by a reviewer who wrote none of the site. Everything ran against a production build on one computer, in headless Chromium, with its own Postgres and Typesense and made-up members (`scripts/dev/account-states.ts`).

**Result:** with a keyboard alone, a member can subscribe, pay, fill and sort the queue, order twice, report a damaged disc and cancel, and staff can pack, ship and check in. Open are small faults in the header, catalog and title page, one of them level A (the "/" key). **Nobody has used the site with a real screen reader yet.**

Run it again: `npm run e2e -- --project=chromium-desktop --project=chromium-phone accessibility` (part of CI). It needs a database named `choovie_` and one letter.

## Faults, worst first

| # | Fault | Who it hurt | State |
| --- | --- | --- | --- |
| 1 | After about 20 actions (remove, undo, add, change card, check in, a button that waits for its answer) the focus fell back to the top of the page | Keyboard and screen reader: start again after each disc | Fixed: it stays, or goes to the next useful place |
| 2 | "Undo" went away after 6 seconds | Anyone slow, keyboard, screen reader | Fixed: it stays until used, closed or replaced, or 6 s after the page changes. Ctrl+Z works too |
| 3 | Many changes were seen but not said: a price with a code, a card that failed, a box checked in, the result of Undo | Screen reader | Fixed: announced |
| 4 | "/" opens search from anywhere and can't be switched off (WCAG 2.1.4, level A) | People who control the computer by voice | **Open, Lane B** |
| 5 | 38 places in the queue got the focus while hidden under the bar at the bottom of a phone | Keyboard, magnifier | Fixed |
| 6 | On a phone, going backwards through a list hides up to 18 "Add" buttons under the filter bar; on the title page the last link is under the bar | Keyboard, magnifier | **Open, Lane B** |
| 7 | At 320 px (400 % zoom) search, not found, log in, register and check-in scrolled sideways, by 14 to 29 px. With more space in the text also staff orders, by 60 px | Magnifier, large text | Fixed |
| 8 | With queue and cart in the header, the Menu button is 18 px too far right at 320 px | Magnifier | **Open, Lane B** |
| 9 | In forced colors the open tab, the reached steps, the box and the chosen condition looked like the rest | High contrast | Fixed |
| 10 | On the plan page after paying, the bar "Add 2 more discs" stuck behind the header and was never seen | Everyone | Fixed |
| 11 | Staff: arrow keys jumped from the disc's condition to the scan field; no link to skip the menu; on a phone the menu did not follow the focus | Staff with keyboard or scanner | Fixed |
| 12 | Password buttons said only "Show"; links in the sign-up were small to touch; dialogs put a second page header in the page | Screen reader, touch | Fixed |
| 13 | The phone menu lost the focus when closed with its X. An Enter right after Escape did nothing | Keyboard, screen reader | Fixed in `Dialog.tsx`, for every dialog |

## What was checked

| Check | How | Result |
| --- | --- | --- |
| axe 4.14: WCAG 2.0 to 2.2 A and AA, best practices | 89 pages and states, phone and desktop: menus, sheets, dialogs, errors, messages, empty lists | No faults |
| Every page has a check | A test compares the table `e2e/accessibility-pages.ts` with `src/app`. All 52 pages are in it, 12 of them through `e2e/staff-catalog.spec.ts` and one through the journey | A new page without a check fails CI |
| Whole job, member | Tests that press keys only: plan with a code, account, pay in the test gateway, fill the queue, both orders, where the box is, cancel the plan. Others sort the queue with Undo and report a damaged disc. The text goes into the fields at once, not key by key, and pages are often opened by address | Works |
| Changing the plan | axe, Tab through the page, and the focus after each action. No keyboard test from start to end | No faults |
| Whole job, staff | Keyboard and typed scans: pack, ship, deliver, check in | Works |
| Tab order, traps, focus in sight | A script pressed Tab on every page at 1440x900, 390x844 and 320x256, and Shift+Tab at the first two. At most 90 to 120 stops a page | No traps. Hidden focus only in fault 6 |
| Sorting without dragging | Move to top and position buttons | Works |
| Target size | axe, and the script measured every stop | Passes. The footer link "X" is 9 px wide |
| Sideways scroll | Every state at 320 px, normal and with WCAG text spacing. Part of the permanent check | Only fault 8, and the result count on search |
| Contrast | All color pairs in `globals.css`, and white on the 491 poster colors | Text at least 6.16, control borders at least 3.44 |
| Forced colors, more contrast | Pictures looked at, and one test | Good, except the points for Lane B below |
| Less motion | All browser tests run with it; the CSS rules were read | Nothing depends on motion |
| Stripe's card fields | Real test-mode fields, add a card and sign-up, nothing saved or paid | All labelled, errors tied to the field and announced, autocomplete set, fits in 320 px |
| Log in | Paste allowed, autocomplete set, no puzzle (3.3.8) | Passes |

Tests for the fixes: `src/test/ui/focus.test.tsx`, the queue, cart, checkout and account form tests in `src/test`, and `e2e/accessibility.spec.ts`.

## Open

**Lane B** (`site`, `catalog`, `title`). The CSS marked "tried" was put into the running page and measured.

1. `header-parts.tsx`: remove the "/" key, or ask for Ctrl or Cmd with it. With it go `aria-keyshortcuts`, the `kbd` and the key press in `e2e/public.spec.ts`.
2. `catalog.css`, tried, 18 hidden buttons to 0: `@media (max-width: 899px) { html:has(.cat-bar) { scroll-padding-top: calc(var(--head) + 90px); } }`
3. `title.css`, tried, the link is in sight: in the block that shows `.title-dock`, add `html:has(.title-dock) { scroll-padding-bottom: 100px; }`
4. `site.css`, tried, 18 px to 0: `@media (max-width: 359px) { .site-tool { min-width: 44px; padding-inline: 8px; } .site-logo img { width: 112px; } }`. This makes the logo smaller on those screens, nothing else about it changes. If the owner doesn't want that, the room must come from somewhere else.
5. `catalog.css`, tried, 53 px to 0: `@media (max-width: 480px) { .cat-head { flex-wrap: wrap; gap: 0 16px; } }`
6. After 4 and 5, take the first line out of `tooWide()` in `e2e/accessibility.spec.ts`. It hides both faults from the check.
7. On screens under 560 px high, `.site-head`, `.cat-bar` and `.title-dock` should not stick: at 400 % zoom they take much of the screen.
8. Forced colors: the word CHOOVIE is white and disappears on a light theme. Give the link behind it `forced-color-adjust: none; background: #020017`. The current page in the menu, the chosen view and format, and the arrows of the selects need a mark that isn't a background.
9. Footer link "X": at least 44 px wide.

**Whoever owns the font sizes:** they are all in px, so a larger font set in the browser changes nothing. Page zoom works.

**Lane I:** `QuickAction` buttons that disappear may lose the focus. Not checked.

**Staff:** "Checking the code…" is said at every scan. Ask somebody who works with it whether that is too much.

## Not tested

- A real screen reader (NVDA, JAWS, VoiceOver, TalkBack). The names, roles and announcements come from the browser's own tree. Do this before going live.
- Real touch screens, a real scanner, voice control, Windows high contrast on a real computer.
- These checks in Firefox and WebKit.
- Whether the words are good to listen to: picture descriptions, headings and links were checked by axe and scripts only.
- People with a disability using the site.
