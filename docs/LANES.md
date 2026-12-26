# Working in a lane

You build one part of Choovie Rentals next to other agents. Read, in this order and in full: `AGENTS.md`, `docs/WORKFLOW.md` (business rules, always wins),
`docs/CONTRACTS.md` (who owns what, shared functions), `docs/DESIGN.md` (look and budgets), `docs/PLAN.md`. This Next.js is newer than you know:
read the guide in `node_modules/next/dist/docs/` for each feature you touch.

## Set up

`scripts/dev/lane-env.sh <letter>` in your worktree makes your own dev database, throwaway test databases and `.env`, and prints your port. Then:

- dev server: `npm run dev -- -p <port>`; stop it when you finish.
- tests: `source .env.test-dbs && npm test` (in a subshell, so your dev `DATABASE_URL` stays). `npm run typecheck`, `npm run build`.
- posters and catalog are shared through `MEDIA_DIR`; don't delete that folder.
- Run independent checks side by side. Check `free -g` before heavy work; six lanes share 94 GB.

## Rules

- Edit only files your lane owns. If you must change another lane's or the lead's file, keep it to a few lines and list it in your report.
- Never change `src/db/schema.ts` or `drizzle/`. If the schema is missing something, say exactly what in your report, and work around it.
- Delete the old files you replace, and the tests that only described the old look. Never drop a test about money, access, limits or replays: rewrite it.
- The logo never changes (`docs/DESIGN.md`). No invented titles, reviews, numbers or policies. No "sample", "demo" or "placeholder" words on public pages.
- Secrets only in `.env`. No email to real people. No live Stripe keys. Don't open visible browser windows: Playwright headless only.
- Don't touch servers, Cloudflare, other repos or other lanes' containers. Don't scrape choovierentals.com.
- Do the work yourself, without subagents of your own.
- Simple code: short functions, plain names, comments only where the reason is not obvious. Reuse what is there. No new dependency without a strong reason.
- UI: use the parts in `src/components/ui` (on `main` soon after you start; until then do the server side first, then `git fetch && git rebase origin/main`).
  Every screen has its loading, empty, error, long-text, signed-out, no-plan and out-of-stock states, works with keyboard and at 390 px, and has 44 px targets.

## Finish

1. Look at your own pages: headless screenshots at 390 and 1440 px, and fix what looks unfinished. Save the final ones as WebP in `docs/evidence/<lane>/` (under 200 KB each).
2. Typecheck, all tests and build green after a rebase on `origin/main`.
3. Commit in small steps, push your branch, open a pull request to `main` with what changed and how you checked it. Don't merge it: the lead does.
4. Stop your servers and run `scripts/dev/lane-env.sh <letter> down`.
5. Report: what works, what you tested and the results, what is missing or doubtful, changes outside your files, schema wishes. Be honest about failures.
