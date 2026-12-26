#!/usr/bin/env bash
# From an empty Ubuntu 24.04 VM to the running site, from this workstation. Safe to repeat.
#   deploy/install.sh talasora@192.168.252.81 [commit, default HEAD]
# SSH_OPTS, MEDIA_DIR: see build-and-send.sh. SITE_URL, SSH_FROM, PROXY_IP: only for another network.
set -euo pipefail
cd "$(dirname "$0")/.."
target=${1:?usage: install.sh user@host [commit]}
commit=$(git rev-parse --short=12 --verify "${2:-HEAD}^{commit}")
read -ra ssh_opts <<< "${SSH_OPTS:-}"
# shellcheck disable=SC2029 # the commands are meant to be put together here
remote() { ssh "${ssh_opts[@]}" "$target" "$@"; }
settings=(); for name in SITE_URL SSH_FROM PROXY_IP; do [ -z "${!name:-}" ] || settings+=("$name=${!name}"); done
# The scripts come from the commit, not from the working folder.
git show "$commit:deploy/vm-setup.sh" | remote sudo env "${settings[@]}" bash -s
git show "$commit:deploy/make-env.sh" | remote sudo env "${settings[@]}" bash -s
deploy/build-and-send.sh "$target" "$commit"
remote sudo "/opt/choovie/releases/$commit/deploy/deploy.sh" "$commit"
remote sudo /opt/choovie/current/deploy/backup.sh
remote sudo /opt/choovie/current/deploy/restore-test.sh
remote sudo /opt/choovie/current/deploy/status.sh || echo "The site runs, but the lines with !! need a look."
