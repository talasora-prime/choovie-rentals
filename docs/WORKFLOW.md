# What Choovie does, and the rules the site must follow

Read from the public site choovierentals.com on 2026-12-26 (home, subscribe, FAQ, terms last updated 2026-12-18, catalog,
title pages). Where older code or Figma copy differs, **this file wins**. Re-read those pages before launch.

## Plans (billed monthly from the sign-up date, one plan per member, shipping included both ways)

| Plan | Price | Discs a month | Orders | Boxes |
| --- | --- | --- | --- | --- |
| Cinematic Gold | $49.99 | 12 | 2 orders of 6 | 1 box of 12 |
| The Masterpiece Collection (popular) | $62.99 | 16 | 2 orders of 8 | 1 box of 16 |
| Infinite Cinema Pass | $120.99 | 32 | 4 orders of 8 | 2 boxes of 16, all 4 at once or 2 at a time, at most 4 orders out |

- `/20off` offers 20% off the first month: $39.99, $50.39, $96.79.
- Upgrade or downgrade charges the full new price. Cancel takes effect at the end of the billing cycle, no refunds. Pause exists.
- Each disc counts. A TV season is usually 3-6 discs, listed one disc per product.

## The member's journey

1. Browse Movies, Shows, Coming Soon. Filters: format, sound and dynamic range, genre (searchable), MPAA rating, boutique
   label, release decade. Sort: name, newest/oldest, release year both ways; Coming Soon also by release date. Grid and list views.
2. Title page: poster, synopsis, year, rating, runtime, sound/HDR, director, cast, trailer, TheTVDB/reviews link, format
   choice, add to cart (rental lines are $0.00), related titles.
3. Subscribe, register, log in.
4. Fill the **Movie Queue** (login needed): reorder by drag and drop, or "move to top". Also possible with keyboard and touch.
5. Cart, then checkout: billing and delivery address, Ground (free) or Priority Mail ($4.99), accept terms.
   The old "$0.01" placeholder charge confused people: don't show it. Say "$0.00 today, included in your plan".
6. A box ships when both of its orders are placed. With one order: "Your discs are waiting for the second order."
   Staff may ship a single order when the member asks.
7. Email: preparing order, shipped with USPS tracking, return reminder, items returned.
8. Return in the same 6x6x2 box: return label over the shipping label, reseal, any blue USPS mailbox.
9. The next box opens when returns are checked in **and** the new month's orders are available.

## Return rules, for orders shipped on or after 2027-01-01

Count from the day USPS confirms delivery. Orders shipped earlier follow the old policy: no due date.

| Day | What happens |
| --- | --- |
| 16 | Reminder email (5 days before the return date) |
| 21 | Return date. After it, new shipments pause until USPS scans the return package |
| 28 | No scan: email a new label and charge a $7.00 label fee |
| 60 | Not received: discs count as purchased, charge current replacement cost of each |

- Email before any charge, and never as the first email about a return: without an earlier reminder or overdue email, the overdue email goes out
  first and the fee opens on the next day at the earliest. A new label because the first expired costs $7.00.
- **Discs missing from a return, our choice until Choovie decides.** The table speaks of whole boxes. When a box comes back without some of its
  discs, the days count on for each disc that is still out: reminder from day 16, shipping pause and overdue email after day 21, both with the names
  of those discs, never on the day of the check-in. No second $7.00 label fee. On day 60 the replacement cost of each missing disc goes to Fees "to
  decide". Nobody is emailed about it or charged until staff approve it. A USPS scan of a second package stops the clock again, and a disc that staff mark as lost costs nothing.
- A disc that arrives damaged: free replacement in the next box. New damage not reported first may be charged.
- Therefore "No late fees", "no due date" and "keep them as long as you like" are **wrong** and must go from the old copy.

## While a box is packed, our choice until Choovie decides

- A copy that can't be found is marked as lost, and another copy of the same disc takes its place.
- No copy left: staff may ship without that disc. It goes to the top of the member's queue, the member gets an email with the reason, and nothing is
  charged. The order still counts as one order of the month.
- Staff may say no to "ship order 1 alone". The member gets the reason by email, the box waits for order 2, and the member may ask again.
- Refunds: staff send all or a part of a payment back on the member's page, with a reason. The member gets an email. Plan, orders and fees stay as they are.
  A refund made in the Stripe Dashboard is noticed the next time somebody refunds that payment. The site moves no money back by itself, except when a charge was not owed any more.

## Accounts

- New members get a link to confirm their email address. Nothing is blocked without it: they see it under Account details and staff see it on the
  member's page. Whether an unconfirmed member may order is Choovie's choice.
- Two roles: staff do the daily work, admins also decide who works here (Staff page) and start the daily job by hand. Nobody changes their own row.
- A new staff person gets a link from the admin to choose a password. It works once, for 3 days.
- Two-step login is each person's own choice (My login). With it the staff area asks for a code from a phone app after the password.

## Shipping facts

Milwaukee, WI. Monday-Friday except postal holidays; orders after 8:00 a.m. Central may ship the next business day.
Ground Advantage 2-5 business days, Priority Mail 1-3. Email support only.

## Staff side (WooCommerce admin does this today; the rebuild has nothing yet)

Titles, discs and stock; orders to pack; make a box from two orders; enter tracking; mark delivered; check returned discs in
one by one; damaged/lost; members and their plan; discount codes; the return-rule jobs; the email outbox.

## "Codes" (assumption, the owner said "movie codes")

Built as two things: **disc codes**, a unique short code on every physical copy (for packing and check-in), and
**discount codes**, such as 20OFF. The live site sells no digital movie codes, so those are out of scope until the owner says so.

## URLs to keep

`/`, `/faq/`, `/movie-que/`, `/subscribe/`, `/20off/`, `/product-type/movies/`, `/product-type/tv-shows/`,
`/product-type/coming-soon/`, `/product/<slug>/`, `/cart/`, `/checkout/`, `/my-account/`, `/privacy-policy/`, `/terms-and-conditions/`.
