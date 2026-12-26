# Wording guide

For every word a visitor or member reads: pages, buttons, errors, emails. `docs/WORKFLOW.md` decides what is true; this file decides how we say it.
Take numbers from `src/lib/rentals/rules.ts` and `src/lib/plans.ts`, never type them again. `src/test/copy-rules.test.ts` fails on the banned phrases below.

## Voice

Plain and short, like the person at the counter who knows the discs. One fact per sentence. Say "you" and "we". Sentence case everywhere: "Movie Queue" and plan names keep their capitals.
No filler ("seamless", "ultimate", "elevate", "unparalleled"), no exclamation marks, no countdowns, no claim we can't prove (title counts, member counts, ratings, "trusted by").
If a sentence still works without a word, drop the word.

## Names

| Say | Not | Meaning |
| --- | --- | --- |
| Movie Queue | wishlist, watchlist, list | Your ordered list of discs to rent. Holds TV discs too |
| order | batch, shipment | 6 or 8 discs you place at once. "Order 1", "order 2" |
| box | package, bubble mailer, envelope | The 6x6x2 cardboard box: 2 orders. The same box is the return box |
| disc | item, product, unit | What you rent. One title in one format |
| title | product, SKU | One movie, or one disc of a TV season |
| return label | shipping sticker | The prepaid USPS label that comes in the box |
| return date | due date, deadline | Day 21 after delivery |
| plan | tier, package, membership | Cinematic Gold, The Masterpiece Collection, Infinite Cinema Pass. Short form "Masterpiece" is fine after the first use |
| member | user, customer, subscriber | Someone with an account |
| 4K UHD, Blu-ray, 3D, DVD | 4k, Blu-Ray, BluRay, UHD disc | Formats, always spelled like this |
| Log in, Log out, My Account | Sign in, Logout | Buttons and links |

Buttons are a verb and what happens: "Add to queue", "Place order 1", "Choose this plan", "Log in". Not "Submit", "Click here", "More info", "Continue" alone.

## Money, dates, numbers

- `$49.99 a month`, `$7.00`, `$4.99`. Always two decimals. Dates: `January 22, 2027`; short in tables: `Jan 22`. Times are Central.
- A rental line: **$0.00**. Checkout total for discs: **"$0.00 today, included in your plan"**. Never a one-cent charge.
- Shipping: "Shipping included both ways." Choices: "USPS Ground Advantage, 2-5 business days, free" and "USPS Priority Mail, 1-3 business days, $4.99".
- First-month offer: "20% off your first month with code 20OFF. Then $49.99 a month."

## States

`{...}` is filled in. First line is the label or heading, second the sentence under it.

| State | Label | Sentence |
| --- | --- | --- |
| Order 1 being filled | Order 1: {5} of {6} discs | Add {1} more disc to place order 1. |
| Waiting for order 2 | Waiting for order 2 | Your discs are waiting for the second order. Your box ships when order 2 is in. |
| Single order asked | You asked us to ship order 1 | We'll email you once we've looked at it. |
| Box ready | Box ready | Both orders are in. We're getting your box ready to ship. |
| Packed | Packed | Your box is packed and leaves with the next USPS pickup. |
| Shipped | Shipped | Your box is on its way. Track it with USPS: {number}. |
| Delivered | Return by {January 22, 2027} | Mail your discs back by then. Use the same box and the return label inside. |
| Delivered, shipped before January 1, 2027 | With you | This box follows the policy in effect when it shipped. |
| Return date close (day 16-21) | Return by {January 22, 2027} | {5} days left. Use the same box and the return label inside. |
| Shipping paused (after day 21) | Shipping paused | Your return date was {January 22, 2027}. New boxes ship again when USPS scans your return. |
| Label fee (day 28) | Return overdue | We've seen no USPS scan. We'll email you a new return label and charge a $7.00 label fee. |
| Purchased (day 60) | Counted as purchased | We haven't received these discs. We'll charge the current replacement cost of each one. We email you first. |
| Return on its way | Coming back | USPS has your return. We'll email you when it's checked in. |
| Checked in | Checked in | All discs are back. Thank you. |
| Next box waits | Next box opens later | Your next box opens when your returned discs are checked in and your new month's orders are available. |
| Month used | All orders used this month | New orders open on {January 14}. |
| Plan paused | Plan paused | You keep your queue. Resume your plan to place an order. |
| Order 1 waits while pausing or cancelling | Order 1 in box {12} hasn't shipped yet | What happens to it, then "Ask us to ship order 1 alone". |
| Plan ending | Plan ends {January 14} | You can use it until then. Mail back any discs you still have by their return date. |
| No plan | No plan yet | Choose a plan to place an order. You can already fill your queue. |
| Signed out | Log in to use your Movie Queue | |
| Out of stock | Out of stock | All copies are out. Keep it in your queue and we'll have it when one comes back. |
| Coming soon | Coming {March 3, 2027} | You can rent it from that day. |
| Damaged disc reported | Damage reported | Thanks for telling us. A replacement comes in your next box, free. |

"Shipping paused" is about late returns; "Plan paused" is the member's own choice. Never mix them. Always say **we email before any charge** next to a fee.

## The return rules in one breath

Use this block, or part of it, wherever the rules come up:

> Mail your discs back within 21 days of delivery. We remind you 5 days before. After day 21, new boxes wait until USPS scans your return.
> No scan by day 28: we send a new label and charge $7.00. Not back by day 60: the discs count as purchased, at replacement cost.
> We always email before any charge. This applies to orders shipped on or after January 1, 2027. Earlier orders follow the policy in effect when they shipped.

## Preview line

Small, once per page at most, in the footer and at checkout: **"Preview: no real orders or payments"**. Not "demo", "sample", "test site" or "placeholder".

## Errors

Say what happened in a few words, then what to do. No codes, no "Oops", no blame, no "something went wrong" alone. Put it next to the field. Keep what was typed.

| Case | Text |
| --- | --- |
| Empty field | Enter your email address. |
| Bad email | Enter an email address like name@example.com. |
| Wrong login | That email and password don't match. Try again or reset your password. |
| Too many tries | Too many tries. Wait 15 minutes, then try again. |
| Disc just went out of stock | {Interstellar} on 4K UHD just went out of stock. Swap it for another disc to place this order. |
| Order not full | Order 1 needs {6} discs. Add {2} more. |
| Too many discs | Order 1 is full at {6} discs. Remove one to add another. |
| Discount code | That code isn't valid. Check the spelling, or go on without it. |
| Card declined | Your card was declined. Check the details or use another card. |
| Saving failed | We couldn't save that. Check your connection and try again. |
| Page failed | This page didn't load. Try again. If it keeps happening, email customersupport@choovierentals.com. |
| No search results | No titles match "{interstelar}". Check the spelling or browse all movies. |
| Empty queue | Your queue is empty. Add the discs you want to see first. |
| Empty cart | No discs in this order yet. Add {6} from your queue. |

## Our story

The owner's own words on the home page, last, after the questions. Copied word for word from the original home page on December 26, 2026.
Never reword, shorten or correct it. A test compares the page with this text.

```text
Our story.
MILWAUKEE, WI
2025

Choovie was about to close its doors.
I couldn’t let that happen, so in 2025 I bought it.

Today we’re a small shop in Milwaukee. Every disc is checked, packed and shipped by hand, and every email is answered by me. I’m not trying to be the biggest rental service, just the one that treats physical media and the people who love it with care.

Thanks for being part of the Choovie crew.

Steve, Owner
```

## Never write

| Wrong | Why | Say instead |
| --- | --- | --- |
| "no late fees", "never a late fee" | There is a $7.00 label fee and a day-60 charge | "Mail your discs back within 21 days of delivery." |
| "no due date", "keep as long as you like", "for as long as your subscription is active" | 21-day return window | as above |
| "bubble mailer", "11 x 8.5", "envelope" | We use one box | "a 6x6x2 cardboard box, also your return box" |
| "$0.01" | Confused people | "$0.00 today, included in your plan" |
| "Over 3,000 titles" or any count | Not true for this preview | Show the covers. Counts only from the database |
| "2-4 business days" | Ground Advantage is 2-5 | "2-5 business days" |
| "return within 30 days after cancelling" | Same 21 days, same rules | "The same return dates apply after you cancel." |
| "Unlimited", "all-you-can-watch" | Plans have disc limits | "32 discs a month" |
| "Call us" | Email support only | "Email customersupport@choovierentals.com" |
