# Deploy: choovie.talasoraprime.com

Visitor -> Cloudflare (proxied) -> 205.209.117.2 -> VM 216 `sites-edge` (Caddy, 192.168.252.32) -> VM 3002 (app).
Everything is on the Proxmox server nypmox32389, reached from VM 416 with `ssh nypmox32389`.

Read `~/Agents/servers-context/SERVERS.md` first. **The owner approved exactly this on 2026-12-26:** create and run VM 3002;
add the choovie site to Caddy on VM 216; add the choovie DNS record in Cloudflare. Anything else on a live server needs a new yes.

## State on 2026-12-26

- VM 3002 doesn't exist. `192.168.252.81` answers nothing and no VM uses it. Check both again just before creating.
- nypmox: 148 GB memory available, `vmdata` 53% used.
- A wildcard record already sends `*.talasoraprime.com` somewhere that times out (error 522). **Don't touch it.** Add an exact record.
- `escargo.talasoraprime.com` (VM 3007) is the same setup, already working. Copy its pattern in Caddy and Cloudflare.
- Cloudflare is signed out in the owner's Chrome (Fely profile). Only the owner signs in.

## 1. VM 3002

Full clone of template 9000 (`tpl-ubuntu-2404-noble-ci`) to `vmdata`, name `choovie-rentals`, 4 cores, 8192 MB, disk grown to 40 GB,
`vmbr1`, `192.168.252.81/24`, gateway and DNS `192.168.252.1`, user `talasora`, on boot, a description, tag `talasoraprime`.
SSH key: only the public `~/.ssh/id_ed25519_servers.pub` of VM 416. No password. After first boot: turn SSH password login off,
security updates on, Docker from its official repository, firewall that allows SSH from 192.168.252.0/24 and the app port only from
192.168.252.32 (Docker bypasses ufw: bind to the VM address and filter in `DOCKER-USER`). Postgres and search stay on 127.0.0.1.
The nightly Proxmox job covers all VMs, so 3002 is included: check the log after its first run.

## 2. App

`/opt/choovie`, Docker Compose, `.env` with secrets **generated on the VM** (mode 600, never in Git, chat or logs).
Deploy an exact Git commit, tag images with it, keep the previous image. Order: database dump, migrate, start, health check, else roll back.
Daily `pg_dump`, keep 14. Test one restore into a throwaway database. Images can be built on VM 416 and copied over SSH.

## 3. Caddy on VM 216 (it also serves about 15 other sites)

1. Save the status code of every site it serves.
2. Copy the file: `Caddyfile.before-choovie-<UTC time>`.
3. Add only the two choovie blocks (HTTP redirect, and `reverse_proxy 192.168.252.81:3000`), like escargo.
4. `caddy validate`, then `systemctl reload caddy`. Never restart.
5. Check every site again. If any changed, put the old file back and reload.

## 4. Cloudflare

Zone `talasoraprime.com` only. Add one record: `A`, `choovie`, `205.209.117.2`, proxied. Look at the escargo record first and match it.
Add nothing else, change nothing else. Then check the certificate, HTTPS redirect, headers, login cookies and that visitor addresses
are right (trust `CF-Connecting-IP` only when the request came through Cloudflare and VM 216).

## Undo

DNS: delete the choovie record. VM 216: restore the saved file and reload. App: start the previous image. Stop VM 3002; deleting it needs a yes.

## It is a preview, not the shop

`PAYMENTS_MODE=stripe` with a test key takes sandbox payments. `make-env.sh` adds the line to an existing `.env`; without it the app does the same.
A missing, mistyped or live key turns payments off: nobody can start a plan, `/api/health` says `"payments":"off"` and `"status":"degraded"`,
and the first lines of the app log say why, without the key. `PAYMENTS_MODE=preview` (recorded, no money moves) is for workstations and CI.
In a production build it is refused as soon as any Stripe key is set.

`noindex` header and robots rule, a small "Preview: no real orders or payments" line, Stripe **test** keys only, and no email to
real customers or to Choovie. Going live on Choovie's own domain is a separate decision.
