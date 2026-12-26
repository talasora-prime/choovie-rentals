#!/usr/bin/env bash
# Dumps the database into /opt/choovie/backups, with the row count of every table from the same moment.
#   sudo backup.sh            daily, keeps 14 (systemd timer)
#   sudo backup.sh <label>    before a deploy or a restore, keeps 5
. "$(dirname "$(readlink -f "$0")")/lib.sh"
need_root
umask 077
label=${1:-daily}
[[ $label =~ ^[a-z0-9-]+$ ]] || die "a label may hold a-z, 0-9 and -"
name="choovie-$(date -u +%Y%m%dT%H%M%SZ)-$label"
file=$BACKUPS/$name
db=$(database_container)
here=$(dirname "$(readlink -f "$0")")

# One snapshot for the counts and the dump, so restore-test.sh can compare them exactly while members use the site.
# The dump gets its real name only when pg_dump finished without an error.
docker exec -i -u root "$db" psql -qAt -F ' ' -U choovie -d choovie -v ON_ERROR_STOP=1 > "$file.counts" <<SQL
begin transaction isolation level repeatable read read only;
select pg_export_snapshot() as snap \gset
\setenv SNAP :snap
\! umask 077; pg_dump -U choovie -d choovie -Fc --snapshot="\$SNAP" -f /backups/$name.part && mv /backups/$name.part /backups/$name.dump
$(cat "$here/count-rows.sql")
commit;
SQL
[ -s "$file.dump" ] || die "pg_dump failed, see $file.part"
[ -s "$file.counts" ] || die "no row counts"
docker exec -u root "$db" pg_restore --list "/backups/$name.dump" >/dev/null || die "the dump cannot be read"

# Names start with the time, so sorting them sorts by age.
remove_old() { # remove_old <keep> <grep options that choose the group>
  local keep=$1 old; shift
  find "$BACKUPS" -maxdepth 1 -name 'choovie-*.dump' -printf '%f\n' | grep "$@" | sort -r | tail -n "+$((keep + 1))" | while read -r old; do
    rm -f "/opt/choovie/backups/${old:?}" "/opt/choovie/backups/${old%.dump}.counts"
  done
}
remove_old 14 -e '-daily\.dump$' || true
remove_old 5 -v -e '-daily\.dump$' || true
say "Backup $name.dump, $(du -h "$file.dump" | cut -f1), $(awk '{ sum += $2 } END { print sum }' "$file.counts") rows in $(wc -l < "$file.counts") tables"
