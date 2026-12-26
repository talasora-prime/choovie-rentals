#!/usr/bin/env bash
# Proves a backup works: restores it into a throwaway database and compares the row count of every table.
#   sudo restore-test.sh [file.dump]    default: the newest. The live database is not touched.
. "$(dirname "$(readlink -f "$0")")/lib.sh"
need_root
name=$(basename "${1:-$(find "$BACKUPS" -maxdepth 1 -name 'choovie-*.dump' | sort | tail -1)}")
dump=$BACKUPS/$name
[ -f "$dump" ] || die "no backup found"
db=$(database_container)
here=$(dirname "$(readlink -f "$0")")
in_db() { docker exec -i -u root "$db" "$@"; }
trap 'in_db dropdb -U choovie --if-exists --force choovie_restore_test' EXIT

say "Restore $name into choovie_restore_test"
in_db dropdb -U choovie --if-exists --force choovie_restore_test
in_db createdb -U choovie choovie_restore_test
in_db pg_restore -U choovie -d choovie_restore_test --exit-on-error --no-owner "/backups/$name"
found=$(in_db psql -qAt -F ' ' -U choovie -d choovie_restore_test < "$here/count-rows.sql")
diff <(printf '%s\n' "$found") "${dump%.dump}.counts" || die "row counts differ (left: restored, right: when dumped)"
say "RESTORE OK: $(wc -l < "${dump%.dump}.counts") tables, $(awk '{ sum += $2 } END { print sum }' "${dump%.dump}.counts") rows, all equal"
