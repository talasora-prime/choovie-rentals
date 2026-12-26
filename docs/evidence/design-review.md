# Design review, December 26, 2026

A fresh look at every page at 390, 768, 1440 and 1920 px: public pages on the live preview, member and staff pages on a local copy.
Compared with the original's pictures (`docs/evidence/original`, `compare/parity.md`) and with `docs/DESIGN.md`.

**Verdict: better than the original on every page we have a picture of. No page looks generic.** What was missing was small content the
original has, and staff details on a phone.

In the pictures below, left is before and right is after.

## Page by page

| Page | Verdict | Fixed here | Still open |
| --- | --- | --- | --- |
| Home | Strong. Films from the first screen | Shelves start under their headings on wide screens | FAQ questions, "Our story", past dates in Coming soon |
| Movies, Coming soon | Clear, fast to scan | One focus ring per card | Small points for Lane B |
| Shows | Better than the original: season by season | | Format marks wrap at 768 |
| Search | Good, also with a typo and with no results | | Empty search on a phone |
| Title page | The best page | Same shelf start as home | Poster does not open large |
| Plans, /20off | Strong, the boxes explain the plans | Help to choose, TV discs, when you pay, Popular | |
| Sign-up, welcome | Short and clear | Real covers in the box instead of blank blocks | |
| FAQ, contact, terms, privacy, not found | Easy to read | Send question is the main button | |
| Log in, register, password | Distinct, simple | "Your name" says it is optional | |
| Account, orders, plan, addresses, payment | Calm, the next step comes first | One lone bullet removed on "Change plan" | |
| Queue | Very good, the box fills as you order | | |
| Cart | Good | A disc that can't ship is named at the top, with one button | Much empty space on a wide screen |
| Checkout, order placed | Clear | | |
| Staff | Quiet and fast | Radio buttons, overlapping text, hidden filters, search button | |

## Fixed

Plans: three answers the original gives, and the Popular mark.

![Plans, answers](design-review/plans-answers.webp)
![Plans at 1920](design-review/plans-wide.webp)

Shelves on a wide screen start under the heading.

![Home at 1920](design-review/home-wide.webp)

Cart with a disc that just went out of stock. Before, the reason stood below all discs and there was no main button.

![Cart](design-review/cart.webp)

Staff on a phone: text that overlapped, and filters outside the screen (the open one was not visible).

![Box page](design-review/box-page.webp)
![Order filters](design-review/orders-filters.webp)

One focus ring per poster card.

![Focus ring](design-review/focus.webp)

The stretched radio buttons on the check-in page were fixed in the staff lane at the same time. Their version is kept.

## Open, most important first

1. **Coming soon keeps past dates (staff and public pages).** Nothing takes a title out of Coming soon on its release day, a person must
   untick it. The first dates are January 5, 2027. Show staff on Today which release days have passed, and leave past dates out of the home list.
2. **Home has no FAQ questions (Lane B).** The original shows five. `src/components/faq/HomeFaq.tsx` is ready and tested, but no page uses it.
3. **"Our story" is missing on home (owner).** It is the owner's own text, so we need a yes before we use it.
4. **The poster on a title page does not open large (Lane B).** The original does this.
5. **The date the original shows on a title page is missing (Lane B).** Ours shows a date only for Coming soon.
6. **The phone menu has no Movie Queue (Lane B).** The original has it. Ours is only an icon without a word. Add it in `src/components/site/nav.ts`.
7. **Shows at 768 px (Lane B):** with four discs, the format marks fall under "Disc 1". Make the drawing smaller, or use one column there.
8. **Search page (Lane B):** the search words count as a filter ("Filters 1") and stand there again as a chip.
9. **Small points (Lane B):** sort is cut to "Newest ar..." on a phone with filters on, a long text leaves a hole above the poster at 768,
   and the grid under "no results" has a wider gap between name and formats. In `catalog.css`, `.cat-list h2 a:focus-visible` needs the same
   override outside the layer as the poster cards at the end of `ui.css`.

## Ideas, not built

1. **Empty search on a phone:** a blank screen until you type. Show Movies, Shows and Coming soon there. Gain: one tap less for people who only look around.
2. **Big box in the cart on a wide screen,** as on the queue. Gain: the empty right half shows what will arrive.

## Checked and fine

- Posters: 77 different titles in two random draws, all the right film or season by eye.
- Catalog: all posters on the first page paint while scrolling, at 390 and 1440.
- Motion: nothing moves by itself. With reduced motion only a short fade is left.
- Hover, focus, pressed, busy, empty and error states exist and look the same across pages.
- One real order was placed on the local copy, from cart to "Order 2 is placed".

Not tested: other browsers than Chromium, a real phone, card payments.
