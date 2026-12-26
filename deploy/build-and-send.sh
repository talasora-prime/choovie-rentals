#!/usr/bin/env bash
# Builds one exact Git commit on this machine and copies images, scripts and posters to the VM.
#   deploy/build-and-send.sh talasora@192.168.252.81 [commit, default HEAD]
# SSH_OPTS: extra ssh options, for example "-i ~/.ssh/id_ed25519_servers". MEDIA_DIR: the posters (default: from .env, else ./media).
# NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: a pk_test_ key, only when test payments are connected.
set -euo pipefail
cd "$(dirname "$0")/.."
target=${1:?usage: build-and-send.sh user@host [commit]}
commit=$(git rev-parse --short=12 --verify "${2:-HEAD}^{commit}")
stripe=${NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:-}
[[ -z $stripe || $stripe == pk_test_* ]] || { echo "ERROR: only a pk_test_ key is allowed" >&2; exit 1; }
[ -z "$(git status --porcelain)" ] || echo "Note: uncommitted changes are not part of $commit."
if [ -z "${MEDIA_DIR:-}" ]; then MEDIA_DIR=$(sed -n 's/^MEDIA_DIR=//p' .env 2>/dev/null | tail -1); MEDIA_DIR=${MEDIA_DIR:-media}; fi
read -ra ssh_opts <<< "${SSH_OPTS:-}"
# shellcheck disable=SC2029 # the commands are meant to be put together here
remote() { ssh "${ssh_opts[@]}" "$target" "$@"; }

echo "== Build $commit"
for part in runner:app tools:tools; do
  git archive "$commit" | docker build --quiet --target "${part%:*}" --tag "choovie-${part#*:}:$commit" \
    --build-arg "APP_COMMIT=$commit" --build-arg "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=$stripe" - >/dev/null
done

echo "== Send images"
if remote "sudo docker image inspect choovie-app:$commit choovie-tools:$commit >/dev/null 2>&1"; then
  echo "already there"
else
  docker save "choovie-app:$commit" "choovie-tools:$commit" | zstd -q -T0 -3 | remote "zstd -dq | sudo docker load -q"
fi

echo "== Send scripts and posters"
receive=$(git show "$commit:deploy/receive.sh" | base64 -w0)
git archive "$commit" compose.prod.yaml deploy | remote "sudo bash -c \"\$(echo $receive | base64 -d)\" receive.sh $commit"
folders=(); for folder in p b; do [ ! -d "$MEDIA_DIR/$folder" ] || folders+=("$MEDIA_DIR/$folder"); done
if [ ${#folders[@]} -gt 0 ]; then
  # File names carry a hash, so a file that is there is right, and old ones stay for a rollback.
  rsync -rt --ignore-existing --chmod=D755,F644 --chown=1000:1000 --rsync-path="sudo rsync" -e "ssh ${SSH_OPTS:-}" "${folders[@]}" "$target:/opt/choovie/media/"
else
  echo "WARNING: no posters in $MEDIA_DIR"
fi
echo "Sent. Next: ssh $target sudo /opt/choovie/releases/$commit/deploy/deploy.sh $commit"
