# shellcheck shell=bash
# Shared by the scripts that run on the VM. Source it, don't run it.
set -euo pipefail

# CHOOVIE_ROOT: only for deploy/test/watch.sh, which tries a script in a folder of its own.
export ROOT=${CHOOVIE_ROOT:-/opt/choovie}
export BACKUPS=$ROOT/backups

say() { printf '%s  %s\n' "$(date '+%H:%M:%S')" "$*"; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
need_root() { [ "$(id -u)" = 0 ] || [ -n "${CHOOVIE_ROOT:-}" ] || die "run this with sudo"; }

current_commit() { [ ! -L "$ROOT/current" ] || basename "$(readlink "$ROOT/current")"; }
previous_commit() { [ ! -L "$ROOT/previous" ] || basename "$(readlink "$ROOT/previous")"; }

# One value from .env, without running the file.
env_value() { sed -n "s/^$1=//p" "$ROOT/.env" | tail -1; }

# compose <commit> <arguments>: every release runs with its own compose file and images.
compose() {
  local commit=$1; shift
  [ -f "$ROOT/releases/$commit/compose.prod.yaml" ] || die "release $commit is not on this machine"
  APP_COMMIT=$commit docker compose --project-directory "$ROOT" --env-file "$ROOT/.env" -f "$ROOT/releases/$commit/compose.prod.yaml" "$@"
}

# start <commit>: true when the app of that release runs and answers.
start() { compose "$1" up -d --no-deps --wait --wait-timeout 90 app && "$ROOT/releases/$1/deploy/check.sh" "$1"; }

# One line that changes when the catalog files of that release change. catalog.sh keeps the line of what is loaded.
catalog_mark() { cat "$ROOT/releases/$1/data/catalog/titles.json" "$ROOT/releases/$1/data/catalog/posters.json" | sha256sum | cut -c1-16; }

database_container() {
  local id
  id=$(docker ps -q --filter label=com.docker.compose.project=choovie --filter label=com.docker.compose.service=postgres)
  [ -n "$id" ] || die "the database is not running"
  echo "$id"
}

app_url() { printf 'http://%s:3000' "$(env_value APP_BIND)"; }

# Two deploys, or a deploy and a restore, never at the same time.
take_lock() { exec 9>"$ROOT/.lock"; flock -n 9 || die "another deploy, rollback or restore is running"; }
