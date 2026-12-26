# Handover, December 26, 2026

For whoever continues after a pause. Read AGENTS.md first.

## Live

https://choovie.talasoraprime.com runs main up to #45 (`63893f4`); `699e910` is still on the server for a rollback. `ssh choovie-vm`, deploy as in DEPLOY.md.

## Open work, in this order

| What | Where | Left |
| --- | --- | --- |
| Calm transitions, caching | `lane-b/smooth` | Numbers before and after, proof that no member's data is shared, pull request |
| Staff dashboard | `lane-d/dashboard` | No cut logo in the folded menu, tests, axe, pull request |

Next step for each: `LOGS=<dir> scripts/dev/check-all.sh <PR numbers>`. All green: merge, deploy, then the live tests (end of `deploy/README.md`).

## After that

1. Deploy the last two, run the live tests in three browsers and the whole live journey, measure speed again.
2. Update EVIDENCE.md, tick the list in PLAN.md.
3. Tidy: the temporary `e2e-staff` login on the server (last command in deploy/README.md), test containers and worktrees of finished lanes.

## Waiting for the owner

GitHub billing (automatic checks), Choovie's product export, an agreement with TMDB for commercial use, whether part-full orders are allowed.
