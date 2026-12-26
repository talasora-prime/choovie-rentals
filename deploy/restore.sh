#!/usr/bin/env bash
# Puts a backup back for real: sudo restore.sh <file.dump>. The site is down for about a minute.
# The database from before is kept as choovie_before_<time>, so nothing is lost if this was the wrong file.
. "$(dirname "$(readlink -f "$0")")/lib.sh"
need_root
name=$(basename "${1:?usage: restore.sh <file in /opt/choovie/backups>}")
[ -f "$BACKUPS/$name" ] || die "$BACKUPS/$name does not exist"
here=$(dirname "$(readlink -f "$0")")
commit=$(current_commit); [ -n "$commit" ] || die "nothing is deployed"
take_lock
"$here/restore-test.sh" "$name"
# A copy, because the backup below may remove the oldest file of its group.
cp -p "$BACKUPS/$name" "$BACKUPS/restoring.dump"
"$here/backup.sh" before-restore
kept=choovie_before_$(date -u +%Y%m%d_%H%M%S)
in_db() { docker exec -u root "$(database_container)" "$@"; }
in_db dropdb -U choovie --if-exists --force choovie_new
in_db createdb -U choovie choovie_new
in_db pg_restore -U choovie -d choovie_new --exit-on-error --no-owner /backups/restoring.dump
rm -f /opt/choovie/backups/restoring.dump
say "Switch databases"
compose "$commit" stop app
in_db psql -q -U choovie -d postgres -v ON_ERROR_STOP=1 -c "select count(pg_terminate_backend(pid)) from pg_stat_activity where datname = 'choovie'" \
  -c "alter database choovie rename to $kept" -c "alter database choovie_new rename to choovie" >/dev/null
compose "$commit" run --rm -T tools scripts/migrate.mjs >/dev/null 2>&1 || die "migration failed; compose.sh run --rm tools scripts/migrate.mjs shows why"
compose "$commit" up -d --no-deps --wait --wait-timeout 90 app
compose "$commit" run --rm -T tools scripts/index-search.mjs
"$here/check.sh" "$commit"
rm -f "$ROOT/catalog-loaded" # This database may hold an older catalog, so the next deploy loads it again.
say "Restored. The database from before is $kept. When you are sure: compose.sh exec postgres dropdb -U choovie $kept"
