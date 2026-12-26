# Handover, December 26, 2026

For whoever continues after a pause. Read AGENTS.md first.

## Live

https://choovie.talasoraprime.com runs `699e910` (main up to #42). `ssh choovie-vm`, deploy as in DEPLOY.md; the one before stays there for a rollback.

## Open work, in this order

| What | Where | Left |
| --- | --- | --- |
| Money fixes from the second look | #43 | Full checks, merge |
| Last faults from the final look | #45 | Same, together with #44 |
| Pop-ups, cart in sight, way into the staff area | #44 (contains #45) | Same, then deploy these three and prove them live |
| Calm transitions, caching | `lane-b/smooth` | Numbers before and after, proof that no member's data is shared; merge main, pull request |
| Staff dashboard | `lane-d/dashboard` | Tests, axe, merge main (#44 changed the header, pop-ups and staff login), pull request |

Next step: `LOGS=<dir> scripts/dev/check-all.sh 43 45 44`. All green: merge, deploy, then the live tests (end of `deploy/README.md`).

## After that

1. Deploy the last two, run the live tests in three browsers and the whole live journey, measure speed again.
2. Update EVIDENCE.md, tick the list in PLAN.md.
3. Tidy: the temporary `e2e-staff` login on the server (last command in deploy/README.md), test containers and worktrees of finished lanes.

## Waiting for the owner

GitHub billing (automatic checks), Choovie's product export, an agreement with TMDB for commercial use, whether part-full orders are allowed.
