#!/usr/bin/env bash
# Goes back to the release before this one: sudo rollback.sh. Run it again to come back. The database is left as it is.
. "$(dirname "$(readlink -f "$0")")/lib.sh"
need_root
take_lock
now=$(current_commit); back=$(previous_commit)
[ -n "$back" ] || die "there is no previous release"
say "Rollback from $now to $back"
if ! start "$back"; then
  say "$back is not healthy, returning to $now"
  start "$now" || die "RETURNING FAILED TOO. Look now: compose.sh logs app"
  die "rollback failed, $now is running"
fi
ln -sfn "releases/$back" "$ROOT/current"
ln -sfn "releases/$now" "$ROOT/previous"
"$ROOT/releases/$back/deploy/install-timers.sh"
say "Done. $back is running."
