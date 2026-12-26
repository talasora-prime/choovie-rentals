#!/usr/bin/env bash
# Docker compose for the running release: sudo compose.sh ps | logs -f app | run --rm tools scripts/make-staff.mjs <email>
. "$(dirname "$(readlink -f "$0")")/lib.sh"
need_root
commit=$(current_commit)
[ -n "$commit" ] || die "nothing is deployed yet"
compose "$commit" "$@"
