#!/usr/bin/env bash
# Starts a release that build-and-send.sh put on this VM: sudo deploy.sh <commit>
# Order: dump the database, migrate, start, check. Not healthy: back to the release that ran before, by itself.
# A migration is never undone, so it must also work with the release before it (docs/CONTRACTS.md, Platform).
. "$(dirname "$(readlink -f "$0")")/lib.sh"
need_root
new=${1:?usage: deploy.sh <commit>}
[[ $new =~ ^[0-9a-f]{12}$ ]] || die "the commit must be the 12 characters that build-and-send.sh printed"
docker image inspect "choovie-app:$new" "choovie-tools:$new" >/dev/null 2>&1 || die "images for $new are not here; run build-and-send.sh first"
[ -f "$ROOT/.env" ] || die "no .env; run make-env.sh first"
# The app refuses live keys too; stop before anything changes. Only the name of the bad line is shown.
if bad=$(grep -E '(sk|rk|pk|rkcs)_live_' "$ROOT/.env" | cut -d= -f1) && [ -n "$bad" ]; then die "live Stripe key in .env: $bad. Test keys only."; fi
take_lock
old=$(current_commit)

say "Deploy $new (now running: ${old:-nothing})"
compose "$new" up -d --wait --wait-timeout 120 postgres typesense
[ -z "$old" ] || "$ROOT/releases/$new/deploy/backup.sh" "before-$new"

say "Migrate"
if ! compose "$new" run --rm -T tools scripts/migrate.mjs > "$ROOT/migrate.log" 2>&1; then
  tail -20 "$ROOT/migrate.log"
  die "migration failed. ${old:-Nothing} keeps running, nothing else was changed."
fi

if [ "$(catalog_mark "$new")" != "$(cat "$ROOT/catalog-loaded" 2>/dev/null)" ]; then
  say "Load the catalog: it is new or changed"
  "$ROOT/releases/$new/deploy/catalog.sh" "$new" || die "the catalog was not loaded. ${old:-Nothing} keeps running."
else
  # Fills the index only when it is missing. Without it the site still works, so this never stops a deploy.
  compose "$new" run --rm -T tools scripts/index-search.mjs || say "WARNING: the search index was not updated"
fi

say "Start"
if ! start "$new"; then
  say "NOT HEALTHY. Last lines of the app log:"
  compose "$new" logs --no-log-prefix --tail 20 app || true
  if [ -z "$old" ] || [ "$old" = "$new" ]; then die "there is no earlier release to go back to"; fi
  say "Going back to $old"
  start "$old" || die "GOING BACK FAILED TOO. Look now: compose.sh logs app"
  die "$new was not healthy. $old is running again."
fi
if [ "$old" != "$new" ]; then
  [ -z "$old" ] || ln -sfn "releases/$old" "$ROOT/previous"
  ln -sfn "releases/$new" "$ROOT/current"
fi
"$ROOT/releases/$new/deploy/install-timers.sh"

# Keep the running release and the one before it.
for folder in "$ROOT"/releases/*/; do
  commit=$(basename "$folder")
  [[ $commit =~ ^[0-9a-f]{12}$ ]] || continue
  if [ "$commit" = "$(current_commit)" ] || [ "$commit" = "$(previous_commit)" ]; then continue; fi
  rm -r "/opt/choovie/releases/${commit:?}"
  docker image rm "choovie-app:$commit" "choovie-tools:$commit" >/dev/null 2>&1 || true
done
say "Done. $new is running, previous: $(previous_commit)"
