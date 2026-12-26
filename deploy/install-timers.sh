#!/usr/bin/env bash
# Installs the systemd timers of this release. deploy.sh and rollback.sh call it.
. "$(dirname "$(readlink -f "$0")")/lib.sh"
need_root
units=$(dirname "$(readlink -f "$0")")/systemd
install -m 644 "$units"/* /etc/systemd/system/
systemctl daemon-reload
for timer in "$units"/*.timer; do systemctl enable -q --now "$(basename "$timer")"; done
