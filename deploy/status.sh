#!/usr/bin/env bash
# Everything about the running site on one screen: sudo status.sh. Exit 1 when something needs a look.
. "$(dirname "$(readlink -f "$0")")/lib.sh"
need_root
bad=0
problem() { echo "  !! $*"; bad=1; }
health=$(curl -s --max-time 5 "$(app_url)/api/health" || echo '{"status":"no answer"}')
echo "Release    $(current_commit) (previous: $(previous_commit))"
echo "Health     $health"
[ "$(jq -r .status <<< "$health" 2>/dev/null)" = ok ] || problem "not healthy"
echo "Containers"; docker ps -a --filter label=com.docker.compose.project=choovie --format '  {{.Names}}  {{.Status}}'
echo "Memory"; docker stats --no-stream --format '  {{.Name}}  {{.MemUsage}}  cpu {{.CPUPerc}}'
echo "Disk       $(df -h --output=used,size,pcent / | tail -1)"
[ "$(df --output=pcent / | tail -1 | tr -dc 0-9)" -lt 85 ] || problem "disk almost full"
newest=$(find "$BACKUPS" -name 'choovie-*.dump' -printf '%T@ %f\n' | sort -n | tail -1)
echo "Backup     ${newest#* } ($(find "$BACKUPS" -name 'choovie-*.dump' | wc -l) kept)"
[ -n "$(find "$BACKUPS" -name 'choovie-*.dump' -mmin -1560)" ] || problem "no backup in the last 26 hours"
echo "Timers"; systemctl list-timers --all --no-pager 'choovie-*' | grep choovie | sed 's/^/  /' || problem "no timers"
failed=$(systemctl list-units --failed --plain --no-legend 'choovie-*' 'docker*' 'ufw*' | awk '{print $1}' | tr '\n' ' ')
[ -z "$failed" ] || problem "failed: $failed (journalctl -u <name>)"
[[ $(iptables -S DOCKER-USER 2>/dev/null) == *"-j DROP"* ]] || problem "the Docker firewall rule is missing: systemctl restart choovie-firewall"
[ ! -f /var/run/reboot-required ] || problem "a security update waits for a reboot"
[ $bad = 1 ] || echo "All good."
exit $bad
