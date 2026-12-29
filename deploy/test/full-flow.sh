#!/usr/bin/env bash
# Tries the whole deploy kit on a throwaway "VM" (a container with systemd) on this workstation, about 4 minutes. No server is touched.
#   deploy/test/full-flow.sh        run everything, then remove the VM
#   KEEP=1 deploy/test/full-flow.sh keep it, to look around. Remove: deploy/test/full-flow.sh down
# It deploys HEAD, checks the firewall, reboots, deploys a good release, a broken one and one with a bad migration,
# rolls back and forth, destroys data and restores it.
set -euo pipefail
cd "$(dirname "$0")/../.."
NAME=choovie-flow; NET=10.87.0
work=${TMPDIR:-/tmp}/choovie-flow
down() {
  docker rm -f -v $NAME-vm $NAME-caddy $NAME-stranger >/dev/null 2>&1 || true
  docker volume rm $NAME-docker $NAME-containerd >/dev/null 2>&1 || true
  docker network rm $NAME >/dev/null 2>&1 || true
}
if [ "${1:-}" = down ]; then down; exit; fi
down
mkdir -p "$work"

passed=0
step() { printf '\n######## %s (%ss)\n' "$*" "$SECONDS"; }
ok() { passed=$((passed + 1)); echo "  ok: $*"; }
fail() { echo "  FAILED: $*"; exit 1; }
same() { if [ "$2" = "$3" ]; then ok "$1"; else fail "$1: expected '$3', got '$2'"; fi; }
[ "${KEEP:-}" = 1 ] || trap down EXIT

step "A throwaway VM, a Caddy proxy and a stranger"
[ -f "$work/key" ] || ssh-keygen -q -t ed25519 -N '' -f "$work/key"
docker build -q -t $NAME-vm -f deploy/test/vm.Dockerfile deploy/test >/dev/null
docker network create --subnet $NET.0/24 $NAME >/dev/null
docker run -d --name $NAME-vm --hostname choovie-rentals --privileged --cgroupns=private --tmpfs /run --tmpfs /run/lock --memory 8g \
  --network $NAME --ip $NET.81 -v $NAME-docker:/var/lib/docker -v $NAME-containerd:/var/lib/containerd $NAME-vm >/dev/null
docker exec $NAME-vm install -d -o talasora -g talasora -m 700 /home/talasora/.ssh
docker exec -i $NAME-vm sh -c 'cat > /home/talasora/.ssh/authorized_keys && chown talasora: /home/talasora/.ssh/authorized_keys' < "$work/key.pub"
sed "s/192\.168\.252\.81/$NET.81/; s/^https:.*{/&\n\ttls internal/" deploy/caddy/choovie.caddy > "$work/Caddyfile"
docker run -d --name $NAME-caddy --network $NAME --ip $NET.32 -v "$work/Caddyfile:/etc/caddy/Caddyfile:ro" caddy:2-alpine >/dev/null
docker run -d --name $NAME-stranger --network $NAME --ip $NET.50 caddy:2-alpine sleep infinity >/dev/null

target=talasora@$NET.81
export SSH_OPTS="-i $work/key -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR"
export SSH_FROM=$NET.0/24 PROXY_IP=$NET.32
read -ra ssh_opts <<< "$SSH_OPTS"
# shellcheck disable=SC2029
vm() { ssh "${ssh_opts[@]}" "$target" "$@"; }
until_true() { for _ in $(seq 60); do if "$@" >/dev/null 2>&1; then return 0; fi; sleep 1; done; return 1; }
sql() { vm "sudo /opt/choovie/current/deploy/compose.sh exec -T postgres psql -qAt -U choovie -d choovie" <<< "$1"; }
running() { vm "curl -s http://$NET.81:3000/api/health" | jq -r .commit; }
site() { curl -sk --resolve "choovie.talasoraprime.com:443:$NET.32" "$@"; }
until_true vm true || fail "no SSH"

export NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_onlyForThisTest123

step "Four releases: HEAD, a good one, a broken one, a bad migration"
git clone -q --no-hardlinks . "$work/src-$$"
release() ( # release <name>: commits what the function change_<name> does
  cd "$work/src-$$"; git checkout -q -B "$1" "$first"; "change_$1"; git add -A
  git -c user.name=test -c user.email=test@localhost commit -qm "test: $1"; git rev-parse --short=12 HEAD
)
change_good() {
  echo "User-visible change" > public/release.txt
  sed -i 's/"director":"Jon Favreau"/"director":"Changed In This Release"/' data/catalog/titles.json
}
change_broken() { sed -i 's/status === "down" ? 503 : 200/503/' src/app/api/health/route.ts; }
change_badsql() {
  echo 'ALTER TABLE "this_table_does_not_exist" ADD COLUMN "x" text;' > drizzle/9999_bad.sql
  jq '.entries += [{idx: 9999, version: "7", when: 4102444800000, tag: "9999_bad", breakpoints: true}]' drizzle/meta/_journal.json > "$work/journal"
  cp "$work/journal" drizzle/meta/_journal.json
}
first=$(git rev-parse --short=12 HEAD)
good=$(release good); broken=$(release broken); badsql=$(release badsql)
MEDIA_DIR=${MEDIA_DIR:-$(sed -n 's/^MEDIA_DIR=//p' .env | tail -1)}; export MEDIA_DIR=${MEDIA_DIR:-$PWD/media}
# All four builds at once; build-and-send.sh then finds them ready.
for commit in "$first" "$good" "$broken" "$badsql"; do
  git -C "$work/src-$$" archive "$commit" -- . ':!data/posters' ':!data/backdrops' | docker build -q --target tools --build-arg "APP_COMMIT=$commit" \
    --build-arg "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=$NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY" - >/dev/null &
done
echo "first $first, good $good, broken $broken, badsql $badsql"

step "One command: empty VM to running site"
deploy/install.sh "$target" "$first"
same "running release" "$(running)" "$first"
send() ( cd "$work/src-$$" && deploy/build-and-send.sh "$target" "$1" )

step "From outside"
same "the page through Caddy" "$(site -o /dev/null -w '%{http_code}' https://choovie.talasoraprime.com/)" 200
same "http goes to https" "$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' --resolve "choovie.talasoraprime.com:80:$NET.32" http://choovie.talasoraprime.com/faq/)" "301 https://choovie.talasoraprime.com/faq/"
same "old address, one redirect" "$(site -L -o /dev/null -w '%{http_code} %{num_redirects} %{url_effective}' https://choovie.talasoraprime.com/shop/)" "200 1 https://choovie.talasoraprime.com/product-type/movies"
for path in /faq/ /cart /my-account/orders /api/auth/signin; do
  to=$(site -o /dev/null -w '%{redirect_url}' "https://choovie.talasoraprime.com$path")
  if [[ $to == https://choovie.talasoraprime.com/* ]]; then ok "$path stays on the public address"; else fail "$path goes to '$to'"; fi
done
same "noindex" "$(site -I https://choovie.talasoraprime.com/ | tr -d '\r' | grep -i '^x-robots-tag' | cut -d' ' -f2-)" "noindex, nofollow"
poster=$(basename "$(find "$MEDIA_DIR/p" -name '*.webp' | head -1)")
same "a poster" "$(site -o /dev/null -w '%{http_code} %{content_type}' "https://choovie.talasoraprime.com/media/p/$poster")" "200 image/webp"
blocked() {
  if docker exec $NAME-stranger nc -z -w 3 $NET.81 3000; then fail "a stranger reaches the app port"; else ok "a stranger cannot reach the app port"; fi
  if docker exec $NAME-caddy nc -z -w 3 $NET.81 3000; then ok "Caddy can"; else fail "Caddy cannot reach the app"; fi
}
blocked
for port in 5432 8108 2375; do if nc -z -w 2 $NET.81 $port; then fail "port $port is open"; else ok "port $port is closed"; fi; done
same "SSH offers keys only" "$(ssh "${ssh_opts[@]}" -o PubkeyAuthentication=no -o BatchMode=yes "$target" true 2>&1 | grep -o 'Permission denied (.*)')" "Permission denied (publickey)"
same ".env is private" "$(vm "stat -c '%a %U' /opt/choovie/.env")" "600 root"
same "the app is not root and cannot write its code" "$(vm "sudo /opt/choovie/current/deploy/compose.sh exec -T app sh -c 'id -u; touch /app/x 2>/dev/null && echo writable || echo read-only'" | tr '\n' ' ')" "1000 read-only "

same "the publishable key is in the image" "$(vm "sudo /opt/choovie/current/deploy/compose.sh exec -T app printenv NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY")" pk_test_onlyForThisTest123
same "the Stripe webhook answers without a login" "$(site -X POST -d '{}' -o /dev/null -w '%{http_code} %{num_redirects}' https://choovie.talasoraprime.com/api/account/stripe/webhook)" "503 0"
payments() { vm "curl -s http://$NET.81:3000/api/health" | jq -r .payments; }
same "without a key payments are off" "$(payments)" off
if vm "echo sk_live_abc | sudo /opt/choovie/current/deploy/make-env.sh set STRIPE_SECRET_KEY" 2>/dev/null; then fail "a live key was accepted"; else ok "a live key is refused"; fi
vm "echo sk_test_onlyForThisTest123 | sudo /opt/choovie/current/deploy/make-env.sh set STRIPE_SECRET_KEY && echo whsec_onlyForThisTest | sudo /opt/choovie/current/deploy/make-env.sh set STRIPE_WEBHOOK_SECRET && sudo /opt/choovie/current/deploy/compose.sh up -d --wait app" >/dev/null 2>&1
same "after one restart the webhook checks signatures" "$(site -X POST -d '{}' -o /dev/null -w '%{http_code}' https://choovie.talasoraprime.com/api/account/stripe/webhook)" 400
same "and payments go through Stripe" "$(payments)" stripe
# A .env from before PAYMENTS_MODE: the app reads it as "stripe", and the next install adds the line.
vm "sudo sed -i '/^PAYMENTS_MODE=/d' /opt/choovie/.env && sudo /opt/choovie/current/deploy/compose.sh up -d --wait app" >/dev/null 2>&1
same "an older .env keeps its payments" "$(payments)" stripe
vm "sudo /opt/choovie/current/deploy/make-env.sh" >/dev/null
same "and gets the new line" "$(vm "sudo grep ^PAYMENTS_MODE= /opt/choovie/.env")" PAYMENTS_MODE=stripe

step "Reboot"
docker restart -t 60 $NAME-vm >/dev/null
until_true vm true || fail "no SSH after the reboot"
# shellcheck disable=SC2016
until_true vm "curl -sf http://$NET.81:3000/api/health" || fail "the site did not come back"
ok "the site came back by itself"
blocked

step "The check every 10 minutes"
watch() { vm "sudo env WATCH_AGAIN=0 /opt/choovie/current/deploy/watch.sh"; }
problems() { sql "select result->>'problems' from job_runs where job = 'server'"; }
same "its timer is on" "$(vm "systemctl is-active choovie-watch.timer")" active
vm sudo systemctl start choovie-backup.service
watch; echo "  staff see: $(problems)"
vm "sudo systemd-run -q --unit=choovie-breaks false" || true
if [[ $(watch) == *"failed: choovie-breaks.service"* ]]; then ok "a failed unit is noticed"; else fail "a failed unit was not noticed"; fi
case $(problems) in *choovie-breaks.service*) ok "a failed unit reaches the staff area" ;; *) fail "staff see '$(problems)'" ;; esac
vm "sudo systemctl reset-failed choovie-breaks.service"
watch >/dev/null
case $(problems) in *choovie-breaks*) fail "it stays after the repair" ;; *) ok "and goes away after the repair" ;; esac
same "one row a day" "$(sql "select count(*) from job_runs where job = 'server'")" 1

step "A good release"
secrets=$(vm "sudo sha256sum /opt/choovie/.env")
sql "create table public.marker (n int); insert into marker select generate_series(1, 1000);"
send "$good"
vm "sudo /opt/choovie/releases/$good/deploy/deploy.sh $good"
same "running release" "$(running)" "$good"
same "data is still there" "$(sql 'select count(*) from marker')" 1000
same "the changed catalog was loaded" "$(sql "select director from titles where slug = 'made'")" "Changed In This Release"
backdrop=$(basename "$(find "$MEDIA_DIR/b" -name '*.webp' | head -1)")
same "a backdrop" "$(site -o /dev/null -w '%{http_code} %{content_type}' "https://choovie.talasoraprime.com/media/b/$backdrop")" "200 image/webp"
same "the image holds the catalog and no pictures" "$(vm "sudo docker run --rm --entrypoint ls choovie-tools:$good data")" catalog
again=$(vm "sudo /opt/choovie/releases/$good/deploy/deploy.sh $good")
same "an unchanged catalog is not loaded again" "$(grep -c 'Load the catalog' <<< "$again" || true)" 0

step "A broken release must go back by itself"
send "$broken"
if vm "sudo /opt/choovie/releases/$broken/deploy/deploy.sh $broken"; then fail "the broken release was accepted"; else ok "deploy.sh reports the failure"; fi
same "the good release runs again" "$(running)" "$good"
same "and is healthy" "$(site https://choovie.talasoraprime.com/api/health | jq -r .status)" ok

step "A bad migration must change nothing"
send "$badsql"
if vm "sudo /opt/choovie/releases/$badsql/deploy/deploy.sh $badsql"; then fail "the bad migration was accepted"; else ok "deploy.sh reports the failure"; fi
same "the good release still runs" "$(running)" "$good"

step "Rollback by hand, and forward again"
vm sudo /opt/choovie/current/deploy/rollback.sh
same "running release" "$(running)" "$first"
vm sudo /opt/choovie/current/deploy/rollback.sh
same "running release" "$(running)" "$good"

step "Backup, disaster, restore"
vm sudo systemctl start choovie-backup.service
dump=$(vm "sudo sh -c 'ls /opt/choovie/backups/*-daily.dump | tail -1'")
vm sudo systemctl start choovie-restore-test.service
ok "the backup and restore-test units work"
sql "drop table marker; update titles set name = 'gone';"
vm "sudo /opt/choovie/current/deploy/restore.sh $(basename "$dump")"
same "the lost rows are back" "$(sql 'select count(*) from marker')" 1000
same "the titles are back" "$(sql "select count(*) from titles where name = 'gone'")" 0
for _ in $(seq 15); do vm "sudo /opt/choovie/current/deploy/backup.sh" >/dev/null; sleep 1; done
same "14 daily backups are kept" "$(vm "sudo sh -c 'ls /opt/choovie/backups/*-daily.dump | wc -l; ls /opt/choovie/backups/*-daily.counts | wc -l'" | tr '\n' ' ')" "14 14 "

step "Everything again: the one command is repeatable"
(cd "$work/src-$$" && deploy/install.sh "$target" "$good") >"$work/again.log" 2>&1 || { tail -40 "$work/again.log"; fail "the second run"; }
tail -30 "$work/again.log"
same "secrets are unchanged" "$(vm "sudo sha256sum /opt/choovie/.env")" "$secrets"
if grep -qE '[0-9a-f]{64}' "$work/again.log"; then fail "a secret was printed"; else ok "no secret in the output"; fi

echo; echo "ALL $passed CHECKS PASSED in ${SECONDS}s"
