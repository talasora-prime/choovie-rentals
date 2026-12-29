# Handover, December 29, 2026

For whoever continues after a pause. Read AGENTS.md first.

## State

https://choovie.talasoraprime.com runs `main`. Everything in the "Done" list of PLAN.md is true, with proof in EVIDENCE.md.
The repository is public since December 29, so GitHub's checks run for free. Nothing secret or personal in commits, pull requests or logs.
Since then staff can also add films with a poster, send money back, add and remove staff, and use two-step login. The server checks itself.
`ssh choovie-vm`; deploy and rollback as in DEPLOY.md and `deploy/README.md`.

## Waiting for the owner

- Where alerts go: a webhook of Slack, Discord or ntfy, then `make-env.sh set ALERT_URL`. Until then problems show only in the staff area.
- Choovie's exports: products and stock (the original says 3,000+ movies, the preview has 590 titles with starter stock), and members.
  `npm run import-members` brings accounts and addresses over from WooCommerce's field names. Plans, saved cards, queues and discs at home
  need the real export, and Choovie's decision when the old shop stops charging and the new one starts.
- An agreement with TMDB before commercial use of its film data and pictures.
- Rules to confirm with Choovie: must an order be full (6 or 8 discs)? What happens to a box that comes back without some discs? May a member
  order before the email address is confirmed? Does Choovie have to charge sales tax? The site adds none.
- Before launch: real Stripe keys, an email sender, the privacy text (it names Cloudways and ShipStation), whether search engines and AI crawlers may read the site.

## Not tried

Real email, real USPS labels and scans, a hardware scanner, a label printer, a real phone, a screen reader.

## Small wishes for later

- "The daily job is late" can show on a new shop if members are brought over with old join dates, until the first run.
- Schema: check-in time and condition on `disc_issues`, billing day on subscriptions, next-attempt time on `email_outbox`, "label sent" on boxes.
