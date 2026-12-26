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

## Principles

1. **Real posters lead.** The first screen shows real covers and one clear action. No stock people, no gradients as posters.
2. **The box is the idea.** Two orders fill a box. Show it as a real, filling box/tray in the queue, cart and account
   ("5 of 6 in order 1"). This is the one memorable thing; use it everywhere the rule matters, and nowhere else.
3. **Format is a first-class fact.** 4K UHD, Blu-ray, 3D and DVD get consistent small spine-like marks, as on a real shelf.
4. One gold action per view. Gold is for actions and progress, not borders.
5. Whole card is the link; add to queue is one tap from any poster, with undo.
6. Say things plainly. "Your box ships when order 2 is in", not marketing filler.
7. Motion only explains: a disc going into the box, a queue reorder. 150-250 ms, off with `prefers-reduced-motion`.

Avoid: glass panels, glowing blobs, purple gradients, pill badges everywhere, tiny uppercase labels above every heading,
identical icon-card rows, fake reviews, fake numbers, countdowns.

## Type and layout

One characterful but readable display face plus one text face, self-hosted, at most two files on the first load. Choose by
trying real titles ("Mission: Impossible - The Final Reckoning"), long and short. Body at least 16px. Poster ratio 2:3 always
reserved, so nothing jumps. Mobile first at 390px: filters in a bottom sheet, search one tap away, sticky primary action.

## Every screen needs

Loading, empty, error, long-text, signed-out, no-plan and out-of-stock states; keyboard use; visible focus; WCAG 2.2 AA contrast;
44px touch targets; correct headings and labels.

## Speed budget (production build, mobile Lighthouse, median of 3)

Performance >= 95, accessibility 100, best practices 100. LCP < 1.8 s, CLS < 0.02, INP < 150 ms, first-load JS < 130 KB
gzip on public pages, search answers < 100 ms on the server. Posters: AVIF/WebP, sized per slot, lazy below the fold.
