#!/usr/bin/env bash
# Makes /opt/choovie/.env on the VM. Secrets are generated here and never printed. Values that exist are kept.
#   sudo make-env.sh             fill in what is missing
#   sudo make-env.sh set NAME    change one value; asks for it without showing it (or reads it from a pipe)
# Defaults for another machine: SITE_URL, APP_BIND, PROXY_IP as environment variables.
set -euo pipefail
umask 077
FILE=/opt/choovie/.env
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "run this with sudo"
install -d -m 755 /opt/choovie
touch "$FILE"; chmod 600 "$FILE"; chown root:root "$FILE"

put() { # put NAME VALUE: written to a copy first, so a crash never leaves half a file
  local copy; copy=$(mktemp "$FILE.XXXX")
  grep -v "^$1=" "$FILE" > "$copy" || true
  printf '%s=%s\n' "$1" "$2" >> "$copy"
  mv "$copy" "$FILE"
}
keep_or() { grep -q "^$1=" "$FILE" || { put "$1" "$2"; echo "added $1"; }; }
secret() { openssl rand -hex 32; }

if [ "${1:-}" = set ]; then
  name=${2:-}
  [[ $name =~ ^[A-Z][A-Z0-9_]*$ ]] || die "usage: make-env.sh set NAME"
  if [ -t 0 ]; then read -rsp "Value for $name (not shown): " value; echo; else IFS= read -r value || true; fi
  [[ $name != TMDB* ]] || die "the TMDB key stays on the workstation; the server never needs it"
  [[ $value != *_live_* ]] || die "live payment keys are not allowed here"
  [[ $name != STRIPE_SECRET_KEY || -z $value || $value =~ ^(sk|rk|rkcs)_test_[A-Za-z0-9_]{12,}$ ]] || die "this is not a complete Stripe test key"
  [[ $name != PAYMENTS_MODE || $value =~ ^(stripe|preview)$ ]] || die "PAYMENTS_MODE is stripe or preview"
  [[ $name != ALERT_URL || -z $value || $value =~ ^https:// ]] || die "ALERT_URL starts with https://"
  [[ $value != *[\'\"\$\`\\#]* ]] || die "the value may not contain quotes, \$, \\ or #"
  put "$name" "$value"
  echo "$name saved. Restart to use it: sudo /opt/choovie/current/deploy/compose.sh up -d app"
  exit
fi

SITE_URL=${SITE_URL:-https://choovie.talasoraprime.com}
APP_BIND=${APP_BIND:-$(ip -4 -o addr show scope global | awk '$2 !~ /^(docker|br-|veth)/ { sub(/\/.*/, "", $4); print $4; exit }')}
[ -n "$APP_BIND" ] || die "no address found for APP_BIND"

keep_or POSTGRES_PASSWORD "$(secret)"
keep_or TYPESENSE_API_KEY "$(secret)"
keep_or AUTH_SECRET "$(secret)"
keep_or JOBS_SECRET "$(secret)"
keep_or APP_BIND "$APP_BIND"
keep_or TRUSTED_PROXY "${PROXY_IP:-192.168.252.32}"
keep_or APP_URL "$SITE_URL"
keep_or AUTH_URL "$SITE_URL"
keep_or SITE_INDEXABLE 0           # 1 only when this is the real shop
keep_or EMAIL_PROVIDER none        # the preview sends nothing
keep_or PAYMENTS_MODE stripe       # without a good test key payments are off, never free
keep_or STRIPE_SECRET_KEY ""       # test keys only
keep_or STRIPE_WEBHOOK_SECRET ""
echo "$FILE is ready ($(grep -c = "$FILE") values, mode $(stat -c %a "$FILE"))."
