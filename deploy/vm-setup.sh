#!/usr/bin/env bash
# Prepares an empty Ubuntu 24.04 VM. Safe to repeat. Runs as root on the VM; from the workstation:
#   ssh talasora@192.168.252.81 'sudo bash -s' < deploy/vm-setup.sh
# Other networks (tests): SSH_FROM, PROXY_IP and OUTSIDE_IF as environment variables.
set -euo pipefail

SSH_FROM=${SSH_FROM:-192.168.252.0/24}   # may use SSH
PROXY_IP=${PROXY_IP:-192.168.252.32}     # the Caddy VM, the only one that may reach the app
OUTSIDE_IF=${OUTSIDE_IF:-$(ip -4 route show default | sed -n 's/.* dev \([^ ]*\).*/\1/p' | head -1)}
APP_PORT=3000

step() { printf '\n== %s\n' "$*"; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "run as root"
[ -n "$OUTSIDE_IF" ] || die "no default network interface found"
# shellcheck source=/dev/null
. /etc/os-release
[ "$ID" = ubuntu ] || die "made for Ubuntu"
in_container() { systemd-detect-virt --quiet --container; }

step "Packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq ca-certificates curl gnupg openssl ufw unattended-upgrades rsync zstd tzdata iptables jq >/dev/null
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  # Docker's published key. A different one must stop us.
  [[ $(gpg --show-keys --with-colons /etc/apt/keyrings/docker.asc) == *9DC858229FC7DD38854AE2D88D81803C0EBFCD88* ]] || die "Docker's key is not the known one"
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $VERSION_CODENAME stable" > /etc/apt/sources.list.d/docker.list
  apt-get update -q
fi

step "Docker settings: small logs, containers keep running while Docker itself is updated"
install -d /etc/docker
wanted='{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "5" }, "live-restore": true }'
docker_changed=no
if [ "$(cat /etc/docker/daemon.json 2>/dev/null)" != "$wanted" ]; then
  printf '%s\n' "$wanted" > /etc/docker/daemon.json
  docker_changed=yes
fi

step "Firewall"
# Published Docker ports skip ufw, so the same rule is written into Docker's own DOCKER-USER chain, at every start, before Docker.
cat > /usr/local/sbin/choovie-firewall <<FW
#!/bin/sh
set -eu
for ipt in iptables ip6tables; do
  \$ipt -w -N DOCKER-USER 2>/dev/null || true
  \$ipt -w -F DOCKER-USER
  \$ipt -w -A DOCKER-USER -i $OUTSIDE_IF -m conntrack --ctstate RELATED,ESTABLISHED -j RETURN
  [ \$ipt = ip6tables ] || \$ipt -w -A DOCKER-USER -i $OUTSIDE_IF -s $PROXY_IP -p tcp -m conntrack --ctorigdstport $APP_PORT -j RETURN
  \$ipt -w -A DOCKER-USER -i $OUTSIDE_IF -j DROP
done
FW
chmod 755 /usr/local/sbin/choovie-firewall
cat > /etc/systemd/system/choovie-firewall.service <<'UNIT'
[Unit]
Description=Only the proxy may reach containers (DOCKER-USER)
Before=docker.service
After=ufw.service
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/local/sbin/choovie-firewall
[Install]
WantedBy=multi-user.target
RequiredBy=docker.service
UNIT
systemctl daemon-reload
systemctl enable -q choovie-firewall.service
/usr/local/sbin/choovie-firewall
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow from "$SSH_FROM" to any port 22 proto tcp comment ssh >/dev/null
ufw allow from "$PROXY_IP" to any port "$APP_PORT" proto tcp comment 'Caddy to the app' >/dev/null
ufw --force enable >/dev/null
ufw status verbose

step "Docker"
apt-get install -yq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin >/dev/null
systemctl enable -q --now docker
[ "$docker_changed" = no ] || systemctl restart docker
docker version --format 'Docker {{.Server.Version}}'

step "SSH: keys only"
login=${SUDO_USER:-root}
home=$(getent passwd "$login" | cut -d: -f6)
[ -s "$home/.ssh/authorized_keys" ] || die "$login has no SSH key yet; turning passwords off would lock you out"
# 00-: sshd takes the first value it reads, and cloud-init writes its own file later in the order.
cat > /etc/ssh/sshd_config.d/00-choovie.conf <<'SSHD'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
X11Forwarding no
MaxAuthTries 4
SSHD
mkdir -p /run/sshd
sshd -t
sshd -T | grep -x 'passwordauthentication no' || die "SSH passwords are still on"
systemctl reload ssh 2>/dev/null || systemctl restart ssh

step "Security updates every day, time zone, log limits, swap"
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'APT'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
APT
systemctl enable -q --now unattended-upgrades apt-daily.timer apt-daily-upgrade.timer
timedatectl set-timezone America/Chicago 2>/dev/null || ln -sfn /usr/share/zoneinfo/America/Chicago /etc/localtime
install -d /etc/systemd/journald.conf.d
printf '[Journal]\nSystemMaxUse=500M\nMaxRetentionSec=2month\n' > /etc/systemd/journald.conf.d/choovie.conf
systemctl restart systemd-journald
if in_container; then
  echo "container: no swap"
elif [ -z "$(swapon --show --noheadings)" ]; then
  [ -f /swapfile ] || { fallocate -l 2G /swapfile; chmod 600 /swapfile; mkswap /swapfile >/dev/null; }
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  printf 'vm.swappiness=10\n' > /etc/sysctl.d/90-choovie.conf
  sysctl -q -p /etc/sysctl.d/90-choovie.conf
fi

step "Folders"
install -d -m 755 /opt/choovie /opt/choovie/releases
install -d -m 700 /opt/choovie/backups
install -d -m 755 -o 1000 -g 1000 /opt/choovie/media /opt/choovie/media/p /opt/choovie/media/b
echo "VM ready. SSH from $SSH_FROM, app port $APP_PORT from $PROXY_IP on $OUTSIDE_IF."
