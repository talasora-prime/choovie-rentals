<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Choovie Rentals: rules for agents

Client rebuild of choovierentals.com by TalaSora Prime. Start with `docs/PLAN.md`, then `docs/WORKFLOW.md`, `docs/DESIGN.md`, `docs/DEPLOY.md`.
Older files (`docs/ui-figma-implementation.md`, `docs/ci.md`, `docs/staging-merge-verification.md`) are history from the first team.

- `docs/WORKFLOW.md` is the truth for business rules. Don't invent titles, prices, reviews, numbers or policies.
- Checks before every merge: `npm run typecheck`, `npm test`, `npm run build`. The database tests need the throwaway database and the search server of `database-tests` in `.github/workflows/check.yml`.
- Never edit a migration that is already on `main`. Add a new one. Only one lane changes the schema at a time.
- Secrets only in `.env`, never in Git, logs or chat. Stripe test keys only; the app must keep refusing live keys.
- Never send email to real customers or to any @choovierentals.com address.
- Don't scrape choovierentals.com: its robots.txt blocks AI crawlers. Opening single pages to compare is fine.
- The Forgejo original (`interns/choovie-rentals`) is read-only for us. So is the tag `original-forgejo-staging`.
- Servers: follow `docs/DEPLOY.md` exactly. Anything beyond it needs the owner's yes.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
