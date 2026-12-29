#!/usr/bin/env bash
# Tries watch.sh with a made-up status.sh and curl, in a folder of its own. A second, no server, no network.
set -euo pipefail
kit=$(cd "$(dirname "$0")/.." && pwd); work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
export CHOOVIE_ROOT=$work/root WATCH_AGAIN=0; mkdir -p "$CHOOVIE_ROOT" "$work/deploy" "$work/bin"
cp "$kit/lib.sh" "$kit/watch.sh" "$work/deploy/"
printf '#!/bin/sh\necho "Health ok"\ncat %q\n! grep -q . %q\n' "$work/state" "$work/state" > "$work/deploy/status.sh"
cat > "$work/bin/curl" <<'STUB'
#!/bin/bash
config=$(cat); url=$(sed -n 's/^url = "\(.*\)"/\1/p' <<< "$config")
for arg in "$@"; do [ "${last:-}" = --data-raw ] && echo "$url $arg" >> "$SENT"; last=$arg; done
[ -z "$url" ] || [ ! -e "$SENT.down" ]
STUB
chmod +x "$work/deploy/status.sh" "$work/bin/curl"; export PATH=$work/bin:$PATH SENT=$work/sent
failed=0
same() { if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1"; diff <(echo "$3") <(echo "$2") || true; failed=1; fi; }
watch() { printf '%s' "$1" > "$work/state"; : > "$SENT"; "$work/deploy/watch.sh" > "$work/out"; cat "$SENT"; }
settings() { printf 'APP_URL=https://shop.test\nJOBS_SECRET=very-secret\nAPP_BIND=127.0.0.1\nALERT_URL=%s\n' "$1" > "$CHOOVIE_ROOT/.env"; }
bad=$'  !! not healthy\n  !! disk almost full\n'

settings https://ntfy.sh/a-name
same "nothing wrong, nothing sent" "$(watch '')" ""
same "a problem is told" "$(watch "$bad")" "https://ntfy.sh/a-name shop.test needs a look: not healthy; disk almost full"
same "once" "$(watch "$bad")" ""
same "the staff area gets it too" "$(jq -c . "$CHOOVIE_ROOT/problems.json")" '{"problems":["not healthy","disk almost full"]}'
same "and when it is over" "$(watch '')" "https://ntfy.sh/a-name shop.test: all good again."
same "the staff area again" "$(jq -c . "$CHOOVIE_ROOT/problems.json")" '{"problems":[]}'
touch "$SENT.down"; watch "$bad" >/dev/null; rm "$SENT.down"
same "a message that could not leave goes with the next run" "$(watch "$bad")" "https://ntfy.sh/a-name shop.test needs a look: not healthy; disk almost full"
same "a check that breaks off is a problem too" "$(watch 'nothing named')" "https://ntfy.sh/a-name shop.test needs a look: status.sh stopped before its end"
settings https://discord.com/api/webhooks/1/x
same "Discord" "$(watch '')" "$(printf 'https://discord.com/api/webhooks/1/x %s' "$(jq -n '{content: "shop.test: all good again.", allowed_mentions: {parse: []}}')")"
settings https://hooks.slack.com/services/x
same "Slack" "$(watch $'  !! a "quote"\n')" "$(printf 'https://hooks.slack.com/services/x %s' "$(jq -n '{text: "shop.test needs a look: a \"quote\""}')")"
settings ""
same "without an address: the staff area only" "$(watch '')" ""
same "nothing secret in the output" "$(grep -cE 'very-secret|hooks.slack|ntfy' "$work/out" || true)" 0
( exec 9>"$CHOOVIE_ROOT/.lock"; flock 9; watch "$bad" >/dev/null; same "it waits while a deploy runs" "$(grep -c 'deploy or restore is running' "$work/out")" 1; exit $failed ) || failed=1
exit $failed
