#!/usr/bin/env bash
# Prepare a worktree: scripts/dev/lane-env.sh <lane letter>. Own dev database, own throwaway test databases, own port. Repeatable.
# Remove again with: scripts/dev/lane-env.sh <lane letter> down
set -euo pipefail
lane=${1:?lane letter}; n=$(( $(printf '%d' "'${lane,,}") - 96 ))
main=$(cd "$(git rev-parse --git-common-dir)/.." && pwd)
auth=$((55500 + n * 2)); frame=$((55501 + n * 2)); port=$((3100 + n)); db="choovie_${lane,,}"
if [ "${2:-}" = down ]; then
  docker rm -f "choovie-$lane-auth" "choovie-$lane-frame" 2>/dev/null || true
  docker exec choovie-rentals-postgres-1 dropdb -U choovie --if-exists --force "$db"; exit
fi
run() { docker inspect "$1" >/dev/null 2>&1 || docker run -d --name "$1" --tmpfs /var/lib/postgresql -p "127.0.0.1:$2:5432" -e POSTGRES_USER="$3" -e POSTGRES_PASSWORD="$3" -e POSTGRES_DB="$4" postgres:17-alpine -c fsync=off -c synchronous_commit=off -c full_page_writes=off >/dev/null; docker start "$1" >/dev/null; }
run "choovie-$lane-auth" "$auth" auth_test choovie_auth_test
run "choovie-$lane-frame" "$frame" framework_test choovie_framework_test
docker exec choovie-rentals-postgres-1 createdb -U choovie "$db" 2>/dev/null || true
[ -f .env ] || cp "$main/.env" .env
set_var() { if grep -q "^$1=" .env; then sed -i "s#^$1=.*#$1=$2#" .env; else echo "$1=$2" >> .env; fi; }
set_var DATABASE_URL "$(grep '^DATABASE_URL=' "$main/.env" | cut -d= -f2- | sed "s#/choovie\$#/$db#")"
set_var AUTH_URL "http://127.0.0.1:$port"; set_var APP_URL "http://127.0.0.1:$port"; set_var PORT "$port"
set_var MEDIA_DIR "$main/media"; set_var TYPESENSE_COLLECTION "titles_${lane,,}"
cat > .env.test-dbs <<EOT
export FRAMEWORK_TEST_DATABASE_URL=postgres://framework_test:framework_test@127.0.0.1:$frame/choovie_framework_test
export DATABASE_URL=postgres://auth_test:auth_test@127.0.0.1:$auth/choovie_auth_test
export AUTH_SECRET=test-only-secret
EOT
[ -d node_modules ] || npm ci --no-audit --no-fund --silent
npm run -s db:migrate; [ -f "$main/media/.ready" ] && npm run -s db:seed
echo "Lane $lane: app http://127.0.0.1:$port (npm run dev -- -p $port), database $db, tests: source .env.test-dbs && npm test"
