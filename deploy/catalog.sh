#!/usr/bin/env bash
# Loads plans, codes and data/catalog of the running release into Postgres and the search index: sudo catalog.sh
# Run it after the first deploy and when the catalog files changed. Safe to repeat.
. "$(dirname "$(readlink -f "$0")")/lib.sh"
need_root
commit=$(current_commit); [ -n "$commit" ] || die "nothing is deployed yet"
compose "$commit" run --rm -T tools scripts/import-catalog.mjs
compose "$commit" run --rm -T tools scripts/index-search.mjs
