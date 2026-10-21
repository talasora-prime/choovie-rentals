# Automatic CI

Forgejo runs `.forgejo/workflows/ci.yaml` on pushes to `dev`, `staging`, and `main`, and when a pull request is opened, reopened or updated. It can also be started manually from Actions.

The `choovie-runner` label selects the persistent runner on VM 1001, registered to the `interns` organization. Each job uses a Node 24 Docker container. The job installs locked dependencies, typechecks, runs the project's test script when present, and builds Next.js. A failing check appears on the commit and pull request.

After the checks pass, a push to `staging` (including a merged PR) automatically deploys that exact commit to VM 1000 (`192.168.211.146:3000`). Pull requests, pushes to `dev` or `main`, and manual workflow runs only run checks. The promotion flow is `dev` -> `staging` -> `main` (production). No production deployment target is configured yet. Keep the workflow when creating a branch or fork; rebase older branches onto current `main` to pick it up. The experimental `ci-test` branch's separate registry/deployment workflow is not the default deployment configuration.

The deployment job uses repository secrets `VM1000_DEPLOY_SSH_KEY` and `VM1000_KNOWN_HOSTS` for a restricted SSH command with pinned host verification. VM 1000 verifies the commit is still the tip of `staging`, downloads that source using the short-lived job token, and builds it in a separate release directory. It preserves `/var/www/choovie-rentals` and its environment settings, reuses the existing Compose database/search volumes, and takes a Postgres backup before migrations. A failed migration or app health check fails the job and attempts to restore the previous app image; database changes are not automatically reversed.

On VM 1000, the deployment command is `/usr/local/sbin/choovie-deploy`. Successful release metadata is in `/var/lib/choovie-deploy/current.json`, previous release metadata is in `previous.json`, source releases are in `releases/`, and database snapshots are in `backups/` under the same root-only directory. Preserve these and the existing `.env` during recovery. Concurrent deployments are serialized, and superseded staging commits are skipped before touching the running app.

VM 1001's root disk is not encrypted. Docker is enabled at boot, and the runner and Docker-in-Docker containers restart unless explicitly stopped. Its runner configuration is `/home/ci-runner/data/runner-config.yml`; keep its credentials private.
