#!/usr/bin/env bash
# Is release <commit> really answering on this VM? Exit 0 when yes.
. "$(dirname "$(readlink -f "$0")")/lib.sh"
want=${1:?usage: check.sh <commit>}
health=$(curl -sS --max-time 10 --retry 5 --retry-all-errors --retry-delay 2 --fail "$(app_url)/api/health") || { say "health check failed"; exit 1; }
[ "$(jq -r .commit <<< "$health")" = "$want" ] || { say "another release answers: $health"; exit 1; }
[ "$(jq -r .status <<< "$health")" = ok ] || say "WARNING: $health"
for path in / /product-type/movies /my-account; do
  code=$(curl -s -o /dev/null --max-time 20 -w '%{http_code}' "$(app_url)$path" || true)
  [ "$code" = 200 ] || { say "$path answers $code"; exit 1; }
done
say "Healthy: $health"
