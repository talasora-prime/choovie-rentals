#!/usr/bin/env bash
# Looks after the site every 10 minutes (systemd timer) and says so when something is wrong, once, and once more when it is good again.
#   sudo watch.sh         runs status.sh; what needs a look goes to the staff area and to ALERT_URL
#   sudo watch.sh test    sends a test message to ALERT_URL
# ALERT_URL is optional: a webhook of Slack, Discord, or ntfy (https://ntfy.sh/<a name nobody can guess>). Set it with make-env.sh set ALERT_URL.
. "$(dirname "$(readlink -f "$0")")/lib.sh"
need_root
here=$(dirname "$(readlink -f "$0")")
told=$ROOT/problems-told
site=$(env_value APP_URL); site=${site#https://}

# The address is a secret, so it goes in through a pipe and never into the process list or the log.
tell() { # tell <text>
  local url body type="application/json"; url=$(env_value ALERT_URL)
  [ -n "$url" ] || return 0
  case $url in
    https://discord.com/* | https://discordapp.com/*) body=$(jq -n --arg text "$1" '{content: $text, allowed_mentions: {parse: []}}') ;;
    https://hooks.slack.com/*) body=$(jq -n --arg text "$1" '{text: $text}') ;;
    https://*) body=$1 type="text/plain; charset=utf-8" ;;
    *) say "ALERT_URL must start with https://"; return 1 ;;
  esac
  printf 'url = "%s"\n' "$url" | curl --config - -sS -o /dev/null --fail --max-time 20 --retry 3 -H "Content-Type: $type" --data-raw "$body" 2>/dev/null || { say "the alert could not be sent"; return 1; }
}

if [ "${1:-}" = test ]; then
  [ -n "$(env_value ALERT_URL)" ] || die "ALERT_URL is not set: sudo make-env.sh set ALERT_URL"
  tell "Test from $site: alerts arrive here." || die "it did not arrive"
  say "Sent."; exit
fi

# A deploy or restore stops the site for a moment on purpose.
exec 8>"$ROOT/.lock"; flock -n 8 || { say "a deploy or restore is running, next time"; exit 0; }; exec 8>&-
# Exit 1 without a problem named: status.sh itself broke off, for example because Docker is down.
look() {
  local out code=0; out=$("$here/status.sh" 2>/dev/null) || code=$?
  sed -n 's/^  !! //p' <<< "$out"
  if [ "$code" != 0 ] && ! grep -q '^  !! ' <<< "$out"; then echo "status.sh stopped before its end"; fi
}
problems=$(look)
# Gone again after half a minute: not worth a message.
if [ -n "$problems" ]; then sleep "${WATCH_AGAIN:-30}"; problems=$(look); fi

if [ "$problems" != "$(cat "$told" 2>/dev/null || true)" ]; then
  if [ -n "$problems" ]; then text="$site needs a look: $(paste -sd ';' <<< "$problems" | sed 's/;/; /g')"; else text="$site: all good again."; fi
  # Not told: try again with the next run.
  if tell "$text"; then printf '%s' "$problems" > "$told"; fi
fi

# For the staff area. When the site itself is down this cannot arrive, but the message above did.
jq -n --arg text "$problems" '{problems: ($text | split("\n") | map(select(. != "")))}' > "$ROOT/problems.json"
printf 'header = "Authorization: Bearer %s"\n' "$(env_value JOBS_SECRET)" |
  curl --config - -sS -o /dev/null --fail --max-time 30 -H "Content-Type: application/json" --data-binary "@$ROOT/problems.json" "$(app_url)/api/jobs/server" || say "the site did not take the result"
if [ -n "$problems" ]; then say "Needs a look:"; echo "$problems"; else say "All good."; fi
