# Handover, December 26, 2026

For whoever continues after a pause. Read AGENTS.md first.

## State

https://choovie.talasoraprime.com runs `main`. Everything in the "Done" list of PLAN.md is true, with proof in EVIDENCE.md. No pull request is open.
`ssh choovie-vm`; deploy and rollback as in DEPLOY.md. While GitHub starts no checks: `scripts/dev/check-all.sh <PR numbers>` before each merge.

## Waiting for the owner

- GitHub billing, so the automatic checks run again.
- Choovie's own product export: the original says 3,000+ movies, the preview has 590 titles with starter stock.
- An agreement with TMDB before commercial use of its film data and pictures.
- Rules to confirm with Choovie: must an order be full (6 or 8 discs)? What happens to a box that comes back without some discs?
- Before going public: real Stripe keys, an email sender, the privacy text (it names Cloudways and ShipStation), whether search engines and AI crawlers may read the site.

## Not tried

Real email, real USPS labels and scans, a hardware scanner, a label printer, a real phone, a screen reader.

## Small wishes for later

- "The daily job is late" can show on a new shop if members are brought over with old join dates, until the first run.
- Schema: check-in time and condition on `disc_issues`, billing day on subscriptions, next-attempt time on `email_outbox`, "label sent" on boxes.
- Refunds are made in the Stripe Dashboard and noted by hand; a button in the staff area would be safer.
