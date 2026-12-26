# Journey review, December 26, 2026

Can a person who doesn't know disc rental by mail do everything without help, and does the staff side fit a small team?

- **Members:** on the live preview (commit efea75b), phone 390x844 and desktop, Stripe test cards, four kinds of people.
- **Staff:** on a local copy with a moved clock, March 8 to May 11, 2027: 13 boxes from order to check-in, day 16 to day 60, plus 24 account states.

**Verdict: yes for the way to the first order, and yes for the normal staff day.** Nobody got lost, no typed text was lost, and every paid
plan was there, also when the tab was closed right after the bank check. What is left are choices people don't see (which format they get)
and cases at the edges (half a return, a last copy that is missing).

## The first order, counted

| Person | Way | Result |
| --- | --- | --- |
| Parent, phone | Home, plans, account, payment, welcome, movies, 6 adds, queue, checkout, placed | 9 screens and 6 adds. Payment took about 2 seconds |
| 4K collector, desktop | Search, exact format, TV season, bank check card | Disc added before login was kept. The bank asked **twice** in one sign-up |
| Old Google link and 20OFF | 20 old addresses, code, plan | All arrive, except `/20OFF` in capitals (fixed) and `/contact/` |
| Refused card, pause, cancel | Refused, second card, pause, cancel | No charge, code and plan kept. Both dialogs say what it costs and until when |

## Still open, most important first

1. **The plus always takes 4K UHD** when it is on the shelf (`AddToQueue`). The original made people choose. Fixed: a list filtered on DVD now
   adds the DVD, and the welcome page explains it. Still to do: remember the last format a member chose, and let them change the format in the queue.
2. **One disc back stops the clock for the whole box** (`checkInDisc`). With 11 of 12 discs still out, the member gets no reminder, no
   overdue email and no fee, and reads "USPS has your return". Fix: after some days in "Coming back" with discs missing, a task on Today and an email. The owner decides how many days.
3. **A box can get stuck in packing** when the last copy is missing: one disc can't be left out or swapped for another format, only the whole order
   cancelled. A hint now says so. Fix: "ship without this disc", with an email to the member.
4. **No email when a monthly payment fails.** Staff see it on Today, the member only in My Account. Fix: one more email kind.
5. **Order 1 waits forever when the plan is paused or ends.** The dialogs don't mention it and staff get no task. Fix: name it in the dialog, list it on Today.
6. **Staff can't say no to "ship order 1 alone" in the app.** The member keeps reading "We'll email you once we've looked at it." A hint now says to email. Fix: a "No" button with an email.
7. **"Mark as delivered" is one page per box.** The return date depends on it. Today now asks for it from the second day. Fix: tick several boxes in the list, or read the USPS status.
8. **Refunds are made in Stripe by hand,** the member page has no button and no note of one.
9. **A swapped-out copy counts as on the shelf** although it may be the one that was missing. The answer now says so. Fix: a "missing" button right there.
10. **TV seasons are added disc by disc,** and search suggestions show only disc 1. Fix: "Add all discs of this season" (Lane B, title page).
11. Small: the sign-up shows one wrong field at a time. FAQ questions on home, the large poster and a few menu points are in [design-review.md](design-review.md).

## The rules in WORKFLOW.md

| Rule | Mark | Where |
| --- | --- | --- |
| Three plans, prices, sizes, boxes; Infinite 4 orders, 2 boxes | Holds | Plans page, sign-up, account state "infinite" |
| 20OFF: $39.99, $50.39, $96.79 | Holds | `/20off`, paid with $96.79 |
| Change charges the full price; cancel at the end of the month; pause | Holds | Changed, paused and cancelled a plan |
| Filters, sorts, grid and list | Holds | Movies, Shows, Coming soon |
| Title page | Holds | Add to queue instead of add to cart |
| Movie Queue: drag, keyboard, to the top, login needed | Holds | Queue on a phone and desktop |
| Checkout: addresses, Ground free, Priority $4.99, terms, $0.00 | Holds | Checkout |
| Box ships with two orders; staff may ship one | Holds | Box page. No way to decline, see 6 |
| Emails: preparing, shipped with tracking, reminder, returned | Holds | Emails page. Text made clearer |
| Return in the same box, over the shipping label | Holds | Account, packing slip, emails |
| Next box after check-in **and** a new month | Holds | Account state "returning" |
| Day 16, 21, 28, 60 | Holds | Daily job: 8 reminders on day 16, 8 overdue on day 22, 8 label fees on day 28, 4 purchases on day 60 |
| The same for a box with one disc back | **Differs** | See 2 |
| Email before any charge, overdue first | Holds | Fee 24 hours after the notice at the earliest |
| No due date for boxes shipped before 2027 | Holds | Account state "old-policy" |
| Damaged on arrival: free replacement; new damage may be charged | Holds | Fee waits for a decision. A reported disc scanned as "Good" now warns |
| No "no late fees" and the like | Holds | Text test |
| Shipping days, 8:00 a.m., email support only | Holds | FAQ, emails |
| Staff: titles, stock, pack, ship, deliver, check in, lost, codes, jobs, outbox | Holds | Whole week done. The note a member writes at checkout was **missing**, now shown |
| Addresses to keep | Holds | All opened |

## The original's functions (parity.md)

Everything on the list works, except:

| Function | Mark |
| --- | --- |
| Choose the format before adding | Differs: title page yes, plus button no, see 1 |
| Poster large on click | Missing (Lane B) |
| Five FAQ questions and "Our story" on home | Missing (Lane B, owner) |
| Twelve new movies on home | Differs: new on 4K, decades and seasons |
| Jump to any page of the catalog | Differs: first, last and next pages, no field for a number |
| Cloudflare Turnstile on forms | Differs: a hidden field on contact and limits on tries |
| Date on a title page | Differs: only for Coming soon |

## Fixed here

- Filter on a format, and the plus adds that format. The welcome page says 4K UHD needs a 4K player.
- Staff: checkout notes on the box page and the slip, a Today task for boxes that may have arrived, USPS links, season and disc in scan answers,
  a warning for a disc the member reported, hints for a missing disc and for saying no.
- Emails: how to ask for order 1 alone, who to ask before the return date, the cost of each disc in the day-60 email.
- Members: "New here?" on the login page, "ships when order 2 is in" at checkout, the return time and who to ask on "Order placed",
  right words for a lost disc and for a paused plan that ends, the declined card text from COPY.md, FAQ answers that point to the buttons in My Account.
- `/20OFF` in capitals.

## Not tested

Real email delivery (held on the preview), a real label scanner and label printer, real USPS scans, browsers other than Chromium, and a live
renewal by Stripe: the renewals ran on the local copy, without Stripe.
