# Automatic CI

Forgejo runs `.forgejo/workflows/ci.yaml` on pushes to `main` and `staging`, and when a pull request is opened, reopened or updated. It can also be started manually from Actions.

The `choovie-runner` label selects the persistent runner on VM 1001, registered to the `interns` organization. Each job uses a Node 24 Docker container. The job installs locked dependencies, typechecks, runs the project's test script when present, and builds Next.js. A failing check appears on the commit and pull request.

These checks do not deploy to staging or production and do not require deployment secrets. Keep the workflow when creating a branch or fork; rebase older branches onto current `main` to pick it up. The experimental `ci-test` branch's separate registry/deployment workflow is not the default CI configuration.

VM 1001's root disk is not encrypted. Docker is enabled at boot, and the runner and Docker-in-Docker containers restart unless explicitly stopped. Its runner configuration is `/home/ci-runner/data/runner-config.yml`; keep its credentials private.
