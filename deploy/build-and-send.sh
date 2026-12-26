#!/usr/bin/env bash
# Builds one exact Git commit on this machine and copies images, scripts and posters to the VM.
#   deploy/build-and-send.sh talasora@192.168.252.81 [commit, default HEAD]
# SSH_OPTS: extra ssh options, for example "-i ~/.ssh/id_ed25519_servers". MEDIA_DIR: the posters (default: from .env, else ./media).
# The Stripe publishable key is written into the browser code, so it comes from here: NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY in the
# environment, else in .env. Test keys only. The secret key and the webhook secret are set on the VM: make-env.sh set NAME.
set -euo pipefail
cd "$(dirname "$0")/.."
target=${1:?usage: build-and-send.sh user@host [commit]}
commit=$(git rev-parse --short=12 --verify "${2:-HEAD}^{commit}")
local_env() { sed -n "s/^$1=//p" .env 2>/dev/null | tail -1; }
stripe=${NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY-$(local_env NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY)}
[ "$stripe" != pk_test_ ] || stripe= # the empty example value
[[ $stripe =~ ^(pk_test_[A-Za-z0-9_]+)?$ ]] || { echo "ERROR: the Stripe publishable key must be a test key (pk_test_...)" >&2; exit 1; }
[ -z "$(git status --porcelain)" ] || echo "Note: uncommitted changes are not part of $commit."
if [ -z "${MEDIA_DIR:-}" ]; then MEDIA_DIR=$(local_env MEDIA_DIR); MEDIA_DIR=${MEDIA_DIR:-media}; fi
read -ra ssh_opts <<< "${SSH_OPTS:-}"
# shellcheck disable=SC2029 # the commands are meant to be put together here
remote() { ssh "${ssh_opts[@]}" "$target" "$@"; }

echo "== Build $commit ($([ -n "$stripe" ] && echo "with" || echo "without") a Stripe test key)"
for part in runner:app tools:tools; do
  git archive "$commit" -- . ':!data/posters' ':!data/backdrops' | docker build --quiet --target "${part%:*}" --tag "choovie-${part#*:}:$commit" \
    --build-arg "APP_COMMIT=$commit" --build-arg "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=$stripe" - >/dev/null
done

echo "== Send images"
# The label tells whether the image there was built with the same Stripe key.
label() { docker image inspect --format '{{index .Config.Labels "choovie.stripe"}}' "choovie-app:$commit"; }
there=$(remote "sudo docker image inspect --format '{{index .Config.Labels \"choovie.stripe\"}}' choovie-app:$commit 2>/dev/null \
  && sudo docker image inspect choovie-tools:$commit >/dev/null 2>&1 && echo complete" || true)
if [ "$there" = "$(label)"$'\n'complete ]; then
  echo "already there"
else
  docker save "choovie-app:$commit" "choovie-tools:$commit" | zstd -q -T0 -3 | remote "zstd -dq | sudo docker load -q"
fi

echo "== Send scripts and posters"
receive=$(git show "$commit:deploy/receive.sh" | base64 -w0)
git archive "$commit" compose.prod.yaml deploy data/catalog | remote "sudo bash -c \"\$(echo $receive | base64 -d)\" receive.sh $commit"
folders=(); for folder in p b; do [ ! -d "$MEDIA_DIR/$folder" ] || folders+=("$MEDIA_DIR/$folder"); done
if [ ${#folders[@]} -gt 0 ]; then
  # File names carry a hash, so a file that is there is right, and old ones stay for a rollback.
  rsync -rt --ignore-existing --chmod=D755,F644 --chown=1000:1000 --rsync-path="sudo rsync" -e "ssh ${SSH_OPTS:-}" "${folders[@]}" "$target:/opt/choovie/media/"
else
  echo "WARNING: no posters in $MEDIA_DIR"
fi
echo "Sent. Next: ssh $target sudo /opt/choovie/releases/$commit/deploy/deploy.sh $commit"
