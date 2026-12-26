#!/usr/bin/env bash
# Unpacks one release (a tar from standard input) into /opt/choovie/releases/<commit>. build-and-send.sh pipes it over SSH.
set -euo pipefail
commit=${1:?commit}
[[ $commit =~ ^[0-9a-f]{12}$ ]] || { echo "not a 12 character commit: $commit" >&2; exit 1; }
install -d /opt/choovie/releases
new=$(mktemp -d "/opt/choovie/releases/.${commit}.XXXX")
tar -x --no-same-owner -C "$new"
chmod 755 "$new"
# Sent before: the same commit has the same files.
if [ -d "/opt/choovie/releases/$commit" ]; then rm -r "${new:?}"; else mv "$new" "/opt/choovie/releases/$commit"; fi
