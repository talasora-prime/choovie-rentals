# Design direction

Goal: clearly better than choovierentals.com, still clearly Choovie. It should feel like a well-kept disc collection in a dark
room, where the posters are the light. Simple enough that a first-time visitor understands the whole service in 20 seconds.

## Keep

The Choovie logo, near-black navy `#020017`, gold `#C9953A` for the main action, white text. Existing routes and words that
members know: Movie Queue, orders, box.

## What is wrong today

| Original site | Team version (`original-forgejo-staging`) |
| --- | --- |
| Generic stock couple fills the first screen; no movies visible | Same photo |
| Posters stuck in thin gold boxes, text to the edge of the page | Most posters are coloured rectangles |
| Tiny grey, widely spaced headings that are hard to read | Invented films (Night Harbor, Paper Moons, The Long Field, Signal, Glasshouse) |
| Every card repeats a big gold "More Info" button | The words "Not in this sample" shown to visitors |
| 3,000 titles, but weak ways to discover them | The Girlfriend carries an Alfred Hitchcock Hour cover; old "no late fees" promise |

## The logo never changes (owner's rule)

Use `public/choovie-logo.svg` and the icons `src/app/icon.svg`, `apple-icon.png`, `favicon.ico` exactly as they are: no redraw, recolour, crop,
animation or replacement. Set only its size, with the original proportions (708 x 136). `src/test/logo.test.ts` fails if a file changes.

## Chosen direction: the shelf (2026-12-26)

Three directions were built with real posters at 390 and 1440 px, pictures in `docs/evidence/directions/`:

| Direction | Idea | Verdict |
| --- | --- | --- |
| **A. The shelf** | Discs stand on a shelf, spine out. Some face you. The spine shows the format and the title | **Chosen.** Only a disc shop can look like this. The format is visible before you read a word, long titles fit, and it still works when a poster is weak |
| B. The box | An open cardboard box fills with posters, order 1 and order 2 | Explains the service best, so its box is kept for the one place it belongs: the two-orders rule |
| C. The programme | One big film and a list of titles | Handsome, but it could be any cinema site and needs a perfect picture for every film |

How it works:

- **Spine**: colour taken from the poster (`posterColor`, always AA with white text), format mark at the top, title running down. `Spine`, `Shelf` in `src/components/ui`.
- **Shelf** on the home page and the title page. Grids stay calm: posters in rows, name and format below.
- **Box**: kraft cardboard, only for the plan's box. Large with posters on the queue page, small with spines (`BoxMeter`) in cart, checkout and account.
- **Type**: Sofia Sans Extra Condensed for titles and headings (it reads like a disc spine), Sofia Sans for text. Two files, self-hosted. Sentence case.
- **Colour**: night `#020017`, gold `#C9953A` for the one main action and progress, kraft `#A67C4E` only for the box, format marks: 4K black, Blu-ray blue, 3D teal, DVD grey-white.

## Principles

1. **Real posters lead.** The first screen shows real covers and one clear action. No stock people, no gradients as posters.
2. **The box is the idea.** Two orders fill a box. Show it as a real, filling box/tray in the queue, cart and account
   ("5 of 6 in order 1"). This is the one memorable thing; use it everywhere the rule matters, and nowhere else.
3. **Format is a first-class fact.** 4K UHD, Blu-ray, 3D and DVD get consistent small spine-like marks, as on a real shelf.
4. One gold action per view. Gold is for actions and progress, not borders.
5. Whole card is the link; add to queue is one tap from any poster, with undo.
6. Say things plainly. "Your box ships when order 2 is in", not marketing filler.
7. Motion only explains: a disc going into the box, a queue reorder. 150-250 ms, off with `prefers-reduced-motion`. See "Motion".

Avoid: glass panels, glowing blobs, purple gradients, pill badges everywhere, tiny uppercase labels above every heading,
identical icon-card rows, fake reviews, fake numbers, countdowns.

## Type and layout

One characterful but readable display face plus one text face, self-hosted, at most two files on the first load. Choose by
trying real titles ("Mission: Impossible - The Final Reckoning"), long and short. Body at least 16px. Poster ratio 2:3 always
reserved, so nothing jumps. Mobile first at 390px: filters in a bottom sheet, search one tap away, sticky primary action.

## Motion

One small system: the times `--motion-fast` (150 ms), `--motion-base` (200 ms), `--motion-slow` (250 ms) and the curve `--ease-out`, only opacity
and transform. Nothing bounces, nothing moves twice, nothing waits for a movement, and nothing glides: a new page starts at its top, Back stands
where it was. `prefers-reduced-motion` switches all of it off in one place (`globals.css`).

| What | How | Where |
| --- | --- | --- |
| Page change | the new content fades in, 150 ms; the header stands still; in the account the tabs, too | `components/site/travel.ts` |
| Click on a poster | the poster goes to its case on the title page, 200 ms | the same file |
| Back and Forward | nothing moves | |
| Filter, sort | the old results stay and dim after 150 ms, so a fast answer shows no change of light | `catalog.css` |
| Slow page | a thin gold line after 150 ms; no skeletons | `site.css` |
| Pop-ups, sheets | rise and fade in, 200 ms; they close at once | `ui.css` |

Browser view transitions are not used: they photograph both pages first, which made each click 150 to 200 ms slower on a slow phone.

## Every screen needs

Loading, empty, error, long-text, signed-out, no-plan and out-of-stock states; keyboard use; visible focus; WCAG 2.2 AA contrast;
44px touch targets; correct headings and labels.

## Speed budget (production build, mobile Lighthouse, median of 3)

Performance >= 95, accessibility 100, best practices 100. LCP < 1.8 s, CLS < 0.02, INP < 150 ms, first-load JS: at most 20 KB of our own on top of React and Next (131 KB)
gzip on public pages, search answers < 100 ms on the server. Posters: AVIF/WebP, sized per slot, lazy below the fold.
