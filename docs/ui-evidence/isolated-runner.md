# Isolated committed-baseline guest QA runner

## Outcome

**PASS for guest rendering and baseline capture, not a UI-fidelity or backend sign-off.** Home and Subscribe return HTTP 200 and render from the same isolated Webpack runner. Six settled guest viewport screenshots and six full-page screenshots were saved and their actual pixels inspected. No website implementation, backend, repository config, or font source was changed.

- Home: <http://localhost:3100/>
- Subscribe: <http://localhost:3100/subscribe>
- Workspace: `/tmp/choovie-ui-qa.TYr7jc`
- Frozen evidence: `/tmp/choovie-ui-qa.TYr7jc/qa-evidence/`
- Source commit: `f43011b92d60304014d40d3b194112099d97cb7a`
- Initial and final verification: **181 tracked files checked, zero Git-blob mismatches**.
- Runner left running: tracked shell **job-4**, wrapper PID **852928**, Next CLI PID **852938**, listening next-server PID **853035**.
- Original `*:3000`, PID **734952**, PPID **734604**, ownership unknown: observed only; **not stopped or restarted**. Repository `.next` was not read, cleared, copied, or changed by these commands.

## Boundary and runtime differences

The snapshot came from `git archive HEAD`, not the dirty working tree. Existing untracked Figma/evidence/planning files were not included. No `.git` or real environment file was copied; no real secrets were read. `node_modules` is a symlink to the existing repository dependency directory; no packages were installed. Runtime compilation/cache output is confined to the temporary project's `.next`. No backend service, migration, account action, cart operation, checkout, or payment was exercised. Figma was not operated.

This selects **Webpack instead of the original Turbopack**. The original nine HTTP-500 screenshots remain failure evidence, not equivalent visual baselines for this runner. No changes were made to `next/font/google`, its one-entry virtual query, TLS validation, fonts, config, or application source.

Runtime versions: Node **v26.8.2**, Next **16.3.8**, capture Chromium **153.0.8010.36**. The runner environment was cleared with `env -i`; only `PATH`, `HOME`, and the two documented QA auth values below were passed. Database/search/payment/mail credentials were not supplied. These screenshots demonstrate credential-free guest output only; do not equate it with production data or authenticated behavior.

## Commands actually used

Shell command cwd for setup, server launches, HTTP checks, and captures was explicitly:

```text
/mnt/storage_pool/Projects/choovie-rentals
```

Capability and ownership checks:

```sh
./node_modules/.bin/next --help
./node_modules/.bin/next dev --help
ps -p 734952 -o pid,ppid,args
ss -ltnp '( sport = :3100 or sport = :3000 )'
```

`next dev --help` explicitly advertised `--webpack`. Port 3100 was free before launch. Setup used `umask 077`, `mktemp -d /tmp/choovie-ui-qa.XXXXXX`, an empty-directory check, and:

```sh
git archive HEAD | tar -x -C /tmp/choovie-ui-qa.TYr7jc
ln -s /mnt/storage_pool/Projects/choovie-rentals/node_modules /tmp/choovie-ui-qa.TYr7jc/node_modules
```

The first compound setup command returned exit 1 without stderr after extracting the archive. The symlink was subsequently created successfully as a separate command. A later environment-path existence probe was blocked by the tool with `Access denied: command references a file matching forbidden pattern ".env"`; no file contents were accessed and the probe was not bypassed. Snapshot identity was established independently by hashing all archived file bytes against Git's tracked blobs.

Identity records:

- `qa-evidence/source-identity.json`: initial 181-file verification.
- `qa-evidence/source-identity-final.json`: final 181-file verification after runtime/captures.
- SHA-256 of `git archive HEAD`: `d4497d533d47561ffdca2f848e2cb17580ac026bcc1cd3032b4eb54454cf58ca`.
- SHA-256 of `git ls-tree -r HEAD`: `b22f5e39b6a1e4d63de78ea0a7fa3b3ae82b62325a2ff566bf9d1c16e88ff03b`.

Initial runner, **job-3** (wrapper PID 839036, server PID 839107), used no auth values:

```sh
env -i PATH="$PATH" HOME="$HOME" \
  /mnt/storage_pool/Projects/choovie-rentals/node_modules/.bin/next \
  dev /tmp/choovie-ui-qa.TYr7jc --webpack --port 3100 --hostname 127.0.0.1
```

It became ready in 3.2s and returned 200 on both routes, but logged:

```text
[auth][error] MissingSecret: Please define a `secret`.
Read more at https://errors.authjs.dev#missingsecret
```

Only **owned job-3** was stopped with `shell_jobs(action:"stop", id:"job-3")`. The final runner, **job-4**, was launched with the allowed dummy guest-QA auth environment:

```sh
env -i PATH="$PATH" HOME="$HOME" \
  AUTH_SECRET=choovie-ui-qa-dummy-local-only-not-for-production \
  AUTH_TRUST_HOST=true \
  /mnt/storage_pool/Projects/choovie-rentals/node_modules/.bin/next \
  dev /tmp/choovie-ui-qa.TYr7jc --webpack --port 3100 --hostname 127.0.0.1
```

The string above is deliberately public, dummy, local-only, and unsuitable for production. No real auth state was transferred. The tracked shell tool does not expose a `background` argument in its actual schema; the long-running foreground launch was automatically adopted as job-4 after two minutes, without an explicit killing timeout. Job-4 reported `Next.js 16.3.8 (webpack)`, ready in 2.8s. Its subsequent log shows repeated HTTP 200 responses, with no MissingSecret or build/font failure.

HTTP evidence was saved using:

```sh
curl --max-time 60 -sS \
  -D /tmp/choovie-ui-qa.TYr7jc/qa-evidence/home.headers \
  -o /tmp/choovie-ui-qa.TYr7jc/qa-evidence/home.html \
  -w 'Home HTTP %{http_code}\n' http://localhost:3100/
curl --max-time 60 -sS \
  -D /tmp/choovie-ui-qa.TYr7jc/qa-evidence/subscribe.headers \
  -o /tmp/choovie-ui-qa.TYr7jc/qa-evidence/subscribe.html \
  -w 'Subscribe HTTP %{http_code}\n' http://localhost:3100/subscribe
```

Both printed **200**. Existing browser tools also opened these actual localhost pages: managed Chrome target `chrome:ephemeral:2CBDB33D44DEE803E27EDDBBB2A48558` and embedded guest target `electron:btab_mvljlh9m_8`. Home's rental heading and featured titles, and Subscribe's three plan names/prices, were observed. Login was present and the cart showed zero; no login or form submission occurred.

## Capture method, payloads, and errors

Existing browser-tool `setFrame` returned `REFUSED: unsupported action frame` on both browser backends. Managed Chrome `Page.captureScreenshot` timed out after 20s; a direct retry with `fromSurface:false` timed out after 30s. Embedded browser capture did return real Home pixels (900×536), which were inspected, but its viewport could not be set. A computer-JS file-save attempt failed with `A dynamic import callback was not specified`; that image was not falsely reported as a saved file.

For exact reproducible viewport sizes, the **already-installed Chromium binary** was therefore launched headless in this owned temporary workspace, with CDP restricted to localhost. No browser package was installed, no user profile was copied, no certificate bypass was used, and all captures still loaded the **same job-4 Next runner**. Port 33100 was verified free first:

```sh
ss -ltn '( sport = :33100 )'
/usr/lib/chromium/chromium --headless --disable-gpu \
  --remote-debugging-address=127.0.0.1 --remote-debugging-port=33100 \
  --user-data-dir=/tmp/choovie-ui-qa.TYr7jc/qa-chrome \
  --no-first-run --no-default-browser-check about:blank
```

This is tracked **job-5**, wrapper PID **866695**, Chromium PID **866703**, listener `127.0.0.1:33100`. Browser stderr contained DBus `NameHasOwner`/bus-address errors and Google browser-registration `DEPRECATED_ENDPOINT` messages; these did not prevent localhost rendering/captures. These are browser-process errors, not app build failures.

Capture driver: `/tmp/choovie-ui-qa.TYr7jc/capture.py`, using existing Node WebSocket/CDP APIs, `Emulation.setDeviceMetricsOverride`, and actual `Page.captureScreenshot` PNG payloads. The initial immediate capture caught pre-hydration tablet navigation overlap; those files were **replaced before freezing** by settled captures. The final driver waits for document load, `document.fonts.ready`, the header's React hydration marker, expected tablet overflow navigation, and 30 stable animation frames. It does not mutate page styles, application state, or source.

Final protocol: DPR **1**, `mobile:false` responsive CSS viewport, viewport heights **844 / 1024 / 1000**, widths **390 / 768 / 1440**. Default guest cookies, no sign-in, no mouse hover, no scroll before capture. Dev indicator and normal browser scrollbars were not hidden. Compare viewport images only with viewport images, and full-page images only with the same full-page protocol: full-page capture can change scrollbar geometry. The additional headless capture browser is a documented difference from the interactive browser-tool observations, not a different application runner.

All paths below are relative to `/tmp/choovie-ui-qa.TYr7jc/qa-evidence/` and exist as real PNGs:

| Route | Viewport PNG | Full-page PNG | Full-page dimensions |
| --- | --- | --- | --- |
| Home | `home-390.png` (390×844) | `home-390-full.png` | 390×2220 |
| Home | `home-768.png` (768×1024) | `home-768-full.png` | 768×1858 |
| Home | `home-1440.png` (1440×1000) | `home-1440-full.png` | 1440×1391 |
| Subscribe | `subscribe-390.png` (390×844) | `subscribe-390-full.png` | 390×1809 |
| Subscribe | `subscribe-768.png` (768×1024) | `subscribe-768-full.png` | 768×1295 |
| Subscribe | `subscribe-1440.png` (1440×1000) | `subscribe-1440-full.png` | 1440×1017 |

`browser-manifest.json` records actual URLs, dimensions, headings, header content, font statuses, byte counts, PNG dimensions, SHA-256 hashes, and diagnostics. All six cases had **zero broken images and zero recorded console warnings/errors, JS exceptions, or failed network requests** in the settled capture interval. Actual **Sora and Libre Franklin** font faces were loaded in all six cases. The first Home/390 case additionally enumerated `Sora Fallback` and `Libre Franklin Fallback` faces with `status:"error"`; the primary webfonts were loaded, pixels rendered, and no font-download/build exception occurred. These nonfatal local fallback-face statuses are retained, not concealed. Remaining unused language-subset font faces are normally `unloaded`.

The gradient movie cards are committed baseline output, not fabricated poster images. No artwork/font substitution was made. Six final full-page payloads were opened and visually inspected after hydration stabilization, in addition to the initial viewport inspections.

## Current ownership and verification

Final `ss -ltnp`:

```text
127.0.0.1:3100   next-server PID 853035   owned isolated Next job-4
127.0.0.1:33100  chromium    PID 866703   owned capture browser job-5
*:3000          next-server PID 734952   UNKNOWN ownership; leave untouched
```

`readlink /proc/853035/cwd` returned `/mnt/storage_pool/Projects/choovie-rentals`, matching the required launch cwd. The explicit Next directory argument, archived-file verification, and temporary `.next` establish which project it serves; cwd alone does not identify its project.

The original repository had no tracked diff at final verification (`git diff --stat` empty). This task's only intentional repository write is this document. Tools automatically maintain their own tracked-shell job infrastructure outside the task's application files.

Capture-driver syntax and its frozen-output refusal were tested. Sync-helper syntax and negative cases for empty manifests, config files, and traversal passed; results are in `qa-evidence/helper-tests.json`. No approved UI sync has been applied. Application unit tests/typecheck/build were **not run**: this was isolated dev-runtime QA, not implementation verification.

## Safe later UI-only sync and equivalent comparison

**Serialize access:** the runner owner and tranche owner/reviewer must agree on one handoff before any sync/capture. Baseline evidence must never be overwritten. Do not archive/copy the whole working tree, use recursive rsync, copy an environment file, replace node_modules, install anything, edit backend/config/fonts, or touch the original server/cache. Do not use this runner for authenticated or write operations.

1. Review the exact tranche-owned file list and diff with its owner. Each approved file must be presentation-only UI or an approved artwork asset. Reject auth/data fetching/business logic, server actions, handlers, backend, config, font files/imports, and dependency changes even if they appear inside a UI component. Ownership and semantic review are human gates; a path allowlist cannot prove them.
2. Pin the reviewed bytes in a **new** JSON manifest inside the QA workspace. Example below is for a tranche that actually owns and has reviewed `src/app/page.tsx`; replace the explicit arguments only with that tranche's approved exact files, never globs/directories:

```sh
python3 - /tmp/choovie-ui-qa.TYr7jc/approved-TRANCHE.json src/app/page.tsx <<'PY'
import hashlib, json, pathlib, sys
root = pathlib.Path('/mnt/storage_pool/Projects/choovie-rentals')
output = pathlib.Path(sys.argv[1])
items = [{'path': p, 'sha256': hashlib.sha256((root / p).read_bytes()).hexdigest()}
         for p in sys.argv[2:]]
assert items
with output.open('x') as f:
    json.dump(items, f, indent=2)
PY
```

3. Re-review those pinned hashes and apply only this manifest:

```sh
python3 /tmp/choovie-ui-qa.TYr7jc/sync-ui.py \
  /tmp/choovie-ui-qa.TYr7jc/approved-TRANCHE.json
```

The existing QA helper rejects traversal, absolute/duplicate paths, source/destination symlinks, directories, changed reviewed source hashes, and repeat application. Its conservative allowlist covers `.tsx`/`.css` under `src/components/`, exact Home/Subscribe page files and `src/app/globals.css`, plus raster/SVG artwork under `public/`; protected paths/fonts are denied. It never deletes files or syncs directories and writes a before/after SHA-256 audit beside the manifest. Other UI paths require an explicit owner-reviewed adjustment to the QA helper allowlist, not a broad directory copy. This helper was syntax/negative-tested but **not used for a positive sync**, preserving the committed baseline. Keep sources quiescent during the serialized copy; stop and inspect on any failure before capturing.

4. Let the same Webpack runner hot-reload, verify both HTTP URLs again, then capture into a **new** output directory:

```sh
python3 /tmp/choovie-ui-qa.TYr7jc/capture.py \
  /tmp/choovie-ui-qa.TYr7jc/qa-comparison-TRANCHE
```

The driver refuses output outside the QA workspace and refuses any directory already containing `browser-manifest.json`. Do not remove that guard or overwrite `qa-evidence`. It checks hydration/layout before capturing; a later intentional navigation redesign may require an explicit reviewed adjustment to its tablet `More` readiness predicate, not an application workaround.

5. Compare the same route, viewport, DPR, headless browser, auth dummy values, Webpack runner, and capture mode against the frozen PNGs. Record the approved manifest/audit, new diagnostics, and any runtime deviations. After the first sync, the runner is **baseline commit plus the recorded UI allowlist**, no longer a byte-identical commit snapshot. Never describe it as the untouched baseline.

No runner restart is needed for UI-only hot reload. Lifecycle actions must target only the currently verified owned jobs; PIDs can be reused. The original PID734952/port3000 remains off limits. The `/tmp` workspace and captures are ephemeral and were not copied into other repository paths.
