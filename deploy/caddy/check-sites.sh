#!/usr/bin/env bash
# Prints the status code of every site in a Caddyfile, asked from the Caddy machine itself. Only reads.
#   ssh sites-edge 'bash -s' < deploy/caddy/check-sites.sh > before.txt      add choovie, reload, then the same into after.txt
#   diff before.txt after.txt                                              only choovie lines may differ
# Other file: ... 'bash -s -- /path/Caddyfile'. Caddy on another address: EDGE=127.0.0.1
set -euo pipefail
file=${1:-/etc/caddy/Caddyfile}
edge=${EDGE:-127.0.0.1}
# Caddy itself reads the file, so imports, snippets and lists of names are all understood.
json=$(caddy adapt --config "$file" --adapter caddyfile 2>/dev/null || sudo -n caddy adapt --config "$file" --adapter caddyfile 2>/dev/null || true)
[ -n "$json" ] || { echo "cannot read $file" >&2; exit 1; }
mapfile -t hosts < <(printf '%s' "$json" | grep -o '"host":\[[^]]*\]' | sed 's/^"host":\[//; s/\]$//' | tr ',' '\n' | tr -d '"' | sort -u)
[ ${#hosts[@]} -gt 0 ] || { echo "no sites found in $file" >&2; exit 1; }
code() { curl -sk -o /dev/null --noproxy '*' --connect-timeout 5 --max-time 15 --resolve "$2:$3:$edge" -w '%{http_code}' "$1://$2/" || true; }
check() { printf '%s http=%s https=%s\n' "$1" "$(code http "$1" 80)" "$(code https "$1" 443)"; }
for host in "${hosts[@]}"; do
  case $host in *\**) echo "$host wildcard, not checked" ;; *) check "$host" & ;; esac
done | sort
