#!/usr/bin/env bash
# Loads plans, codes and data/catalog of the running release into Postgres and the search index: sudo catalog.sh
# The first deploy runs it. Run it again when the catalog files changed. Safe to repeat.
. "$(dirname "$(readlink -f "$0")")/lib.sh"
need_root
commit=${1:-$(current_commit)}; [ -n "$commit" ] || die "nothing is deployed yet"
compose "$commit" run --rm -T tools scripts/import-catalog.mjs
compose "$commit" run --rm -T tools scripts/index-search.mjs
