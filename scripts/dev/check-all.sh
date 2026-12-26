#!/usr/bin/env bash
# All jobs of .github/workflows/check.yml on this computer, for when GitHub cannot run them. About 5 minutes.
#   scripts/dev/check-all.sh 37 38    these pull requests together, merged with main as it is now
#   scripts/dev/check-all.sh main     what is on main at GitHub
# shellcheck disable=SC2155,SC2329
# A clean checkout without .env, own throwaway databases on free ports. Everything is removed at the end; the logs stay.
set -euo pipefail
what=${*:?pull request numbers, or a branch}; repo=$(cd "$(dirname "$0")/../.." && pwd)
git -C "$repo" fetch -q origin main
id=choovie-check-$$; work=$(mktemp -d); dir=$work/repo; logs=${LOGS:-$(mktemp -d /tmp/choovie-check-logs-XXXX)}; mkdir -p "$logs"
cleanup() {
  docker rm -f "$id-tests" "$id-review" "$id-shop" "$id-search" "$id-search2" >/dev/null 2>&1 || true
  docker rmi "choovie-tools:$id" >/dev/null 2>&1 || true
  git -C "$repo" worktree remove --force "$dir" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

if [[ $1 =~ ^[0-9]+$ ]]; then
  git -C "$repo" worktree add -q --detach "$dir" origin/main; head=
  for number in "$@"; do
    git -C "$repo" fetch -q origin "refs/pull/$number/head"; one=$(git -C "$repo" rev-parse FETCH_HEAD); head+="${one:0:7} "
    git -C "$dir" -c user.name=check -c user.email=check@localhost merge -q --no-edit "$one"
  done
else
  git -C "$repo" worktree add -q --detach "$dir" "origin/$1"; head="$(git -C "$dir" rev-parse --short HEAD) "
fi
cd "$dir"
echo "Checking $what at ${head}on main $(git rev-parse --short origin/main). Logs: $logs"

# The host picks the ports, so two runs can go side by side.
pg() { docker run -d --name "$id-$1" --tmpfs "$2" -p 127.0.0.1::5432 -e POSTGRES_USER="$4" -e POSTGRES_PASSWORD="$4" -e POSTGRES_DB="$5" "$3" -c fsync=off >/dev/null; }
search() { docker run -d --name "$id-$1" -p 127.0.0.1::8108 -e TYPESENSE_API_KEY=ci-only -e TYPESENSE_DATA_DIR=/tmp typesense/typesense:30.2 >/dev/null; }
port() { docker port "$id-$1" "$2" | head -1 | cut -d: -f2; }
pg tests /var/lib/postgresql/data postgres:17-alpine auth_test choovie_auth_test
pg review /var/lib/postgresql/data postgres:17-alpine auth_test choovie_auth_test
pg shop /var/lib/postgresql postgres:18-alpine choovie choovie_e
search search; search search2
free_port() { node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})'; }

export NEXT_TELEMETRY_DISABLED=1 CI=1 TYPESENSE_HOST=127.0.0.1 AUTH_SECRET=ci-only-auth-secret-not-a-deployment-key
npm ci --no-audit --no-fund >"$logs/install.log" 2>&1 || { tail -20 "$logs/install.log"; exit 1; }
for name in tests review shop; do
  for _ in $(seq 60); do docker exec "$id-$name" psql -h 127.0.0.1 -U "$([ $name = shop ] && echo choovie || echo auth_test)" -d "$([ $name = shop ] && echo choovie_e || echo choovie_auth_test)" -c 'select 1' >/dev/null 2>&1 && break; sleep 0.5; done
done
for name in search search2; do for _ in $(seq 60); do curl -sf "http://127.0.0.1:$(port $name 8108)/health" >/dev/null && break; sleep 0.5; done; done

types_and_ui() { npm run typecheck && npm run test:legal; }
database_tests() {
  export DATABASE_URL="postgres://auth_test:auth_test@127.0.0.1:$(port tests 5432)/choovie_auth_test" TYPESENSE_API_KEY=ci-only TYPESENSE_PORT; TYPESENSE_PORT=$(port search 8108)
  npm run test:disposable && npm run test:catalog && npm run test:account && npm run test:security
}
review_tests() { DATABASE_URL="postgres://auth_test:auth_test@127.0.0.1:$(port review 5432)/choovie_auth_test" npm run test:review; }
browser() {
  export DATABASE_URL="postgres://choovie:choovie@127.0.0.1:$(port shop 5432)/choovie_e" TYPESENSE_API_KEY=ci-only TYPESENSE_PORT MEDIA_DIR=$work/media PAYMENTS_MODE=preview E2E_PORT E2E_NO_BUILD=1
  TYPESENSE_PORT=$(port search2 8108); E2E_PORT=$(free_port)
  npx playwright install --only-shell chromium && npm run db:migrate && npm run db:seed && npm run search:index &&
    node --import tsx e2e/test-posters.mts "$MEDIA_DIR" && npm run build &&
    npm run e2e -- --project=chromium-desktop --project=chromium-phone --project=journey-desktop --project=journey-phone
}
images() {
  docker build --target tools --tag "choovie-tools:$id" --build-arg APP_COMMIT="$(git rev-parse --short=12 HEAD)" . &&
    docker run --rm --read-only --entrypoint sh "choovie-tools:$id" -c 'test "$(id -u)" = 1000 && test -f server.js && ls scripts/migrate.mjs scripts/import-catalog.mjs scripts/index-search.mjs'
}
deploy_scripts() {
  docker run --rm -v "$PWD:/mnt:ro" koalaman/shellcheck:stable -x -P SCRIPTDIR deploy/*.sh deploy/caddy/*.sh deploy/test/*.sh e2e/*.sh scripts/dev/*.sh &&
    docker run --rm -v "$PWD/deploy/caddy:/caddy:ro" caddy:2-alpine caddy validate --adapter caddyfile --config /caddy/choovie.caddy &&
    touch .env && APP_COMMIT=x POSTGRES_PASSWORD=x TYPESENSE_API_KEY=x APP_BIND=127.0.0.1 docker compose -f compose.prod.yaml config --quiet
}

declare -A pids; failed=0
for job in types_and_ui database_tests review_tests images deploy_scripts browser; do
  ( set +e; $job >"$logs/$job.log" 2>&1 ) & pids[$job]=$!
done
for job in types_and_ui deploy_scripts review_tests database_tests images browser; do
  if wait "${pids[$job]}"; then echo "pass  $job"; else echo "FAIL  $job  $logs/$job.log"; failed=1; fi
done
grep -hE '^\s+[0-9]+ (passed|failed|flaky|skipped)' "$logs/browser.log" || true
exit $failed
