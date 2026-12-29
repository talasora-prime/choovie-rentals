# Deploy kit

Runs on your workstation: `install.sh`, `build-and-send.sh`. Runs on the VM with sudo, from `/opt/choovie/current/deploy/`: everything else.
Give SSH its key once: `export SSH_OPTS="-i ~/.ssh/id_ed25519_servers"`. `VM=talasora@192.168.252.81`.

| Job | Command |
| --- | --- |
| Empty VM to running site | `deploy/install.sh $VM` (deploys the commit you are on; safe to repeat) |
| New release | `deploy/build-and-send.sh $VM`, then the command it prints: `ssh $VM sudo /opt/choovie/releases/<commit>/deploy/deploy.sh <commit>` |
| Back to the release before | `sudo rollback.sh` (again to come forward) |
| How is it going? | `sudo status.sh` |
| Logs, one-off commands | `sudo compose.sh logs -f app`, `sudo compose.sh run --rm tools scripts/<name>.mjs` |
| Load the catalog again (a deploy does it when `data/catalog` changed) | `sudo catalog.sh` |
| Change a setting | `sudo make-env.sh set STRIPE_WEBHOOK_SECRET` asks for the value without showing it, then `sudo compose.sh up -d --wait app` |
| The only admin lost the phone of the two-step login | `sudo compose.sh run --rm tools scripts/make-staff.mjs <email> --reset-two-step` |
| Bring members of the old shop over (accounts and addresses) | `ssh $VM sudo /opt/choovie/current/deploy/compose.sh run --rm -T tools scripts/import-members.mjs - < members.csv` looks only. Make a backup, then the same with `--save` |
| Backup, prove it, put it back | `sudo backup.sh`, `sudo restore-test.sh`, `sudo restore.sh <file in /opt/choovie/backups>` |
| Get a message when something is wrong | `sudo make-env.sh set ALERT_URL` (a webhook of Slack, Discord or ntfy), then `sudo watch.sh test` |
| Try all of this without a server | `deploy/test/full-flow.sh` (a container that acts as the VM, about 4 minutes) |

- **Stripe**: test keys only; live keys are refused in three places. The publishable key is a setting inside the image: it is read from
  `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` in the environment or `.env` of the workstation when the image is built.
- **Payments**: `PAYMENTS_MODE` is `stripe` on the VM; an older `.env` without the line means the same. When the key is missing, mistyped or
  live, payments are off: no plan starts, `status.sh` shows `"payments":"off"`, and `sudo compose.sh logs app | grep -i payments` says why.
- **Migrations** are never undone. A deploy that fails goes back to the old image on the new schema, so every migration must also work with
  the release before it: add first, drop or rename one release later. A migration that fails changes nothing and the old release keeps running.
- **Kept**: two releases, 14 daily dumps, 5 from before a deploy or restore. Posters are never deleted.
- **Timers** (`systemctl list-timers 'choovie-*'`): backup 03:15, restore test on Sunday 04:00, daily job 10:00, emails every 5 minutes, all Milwaukee time.
  `watch.sh` runs `status.sh` every 10 minutes. What is wrong stands in the staff area under Today, and goes to `ALERT_URL` once when it starts
  and once when it is over. It runs on the VM itself, so it can't tell anybody when the whole VM is off.
- **Caddy**: `caddy/choovie.caddy` is what to add on VM 216. `caddy/check-sites.sh` lists the status of every site there, for before and after.
- After Cloudflare works, check that visitor addresses are real: `sudo compose.sh exec postgres psql -U choovie -c "select key from rate_limits"` after a
  wrong login must show your own address, not 192.168.252.x and not a Cloudflare one.

## Check the live site

From the repository on your workstation. The first command only reads. The others make one member per run, `e2e-<time>-<4 letters>@example.com`,
pay with a test card and cancel the plan again. The last line they print says what is left on the site.

```sh
export E2E_BASE_URL=https://choovie.talasoraprime.com
npm run e2e -- --project=chromium-desktop --project=chromium-phone
E2E_LIVE=1 npm run e2e -- --project=live-desktop        # or live-phone. Orders nothing.
```

With a staff login it also orders a box, packs, ships, delivers and checks it in, so every disc is back on its shelf:

```sh
STAFF='node scripts/make-staff.mjs e2e-staff@example.com --out /tmp/staff.txt >&2'
tools() { ssh $SSH_OPTS $VM "sudo /opt/choovie/current/deploy/compose.sh run --rm -T --entrypoint sh tools -c '$1'"; }
(umask 077; tools "$STAFF && cat /tmp/staff.txt" > /tmp/e2e-staff.txt)
E2E_LIVE=1 E2E_STAFF_FILE=/tmp/e2e-staff.txt npm run e2e -- --project=live-desktop
rm /tmp/e2e-staff.txt; tools "$STAFF"                   # A new password that nobody has seen, and the old login ends.
```

If a run stops halfway, its last line names the box: cancel or finish it in `/staff/boxes/<number>`.
