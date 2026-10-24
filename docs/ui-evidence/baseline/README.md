# Choovie guest baseline — blocked application rendering

**Outcome: INCONCLUSIVE for guest UI/fidelity/accessibility.** Nine real screenshots were saved, but every requested route returned HTTP 500 and rendered the Next.js build-error overlay, not the Choovie guest interface. These are error-baseline evidence, not successful website screenshots.

## Capture identity and method

- Date: 2026-10-23 UTC. Per-capture timestamps, current URLs, SHA-256 hashes, measurements, accessibility snapshots and console/network observations are in [browser-observations.json](browser-observations.json).
- Verified existing process PID **734952** has cwd `/mnt/storage_pool/Projects/choovie-rentals`. HTTP bodies contained Next/font-error markers, not Laravel markers; see [http-observations.json](http-observations.json). The separate project's controller server configuration was neither used nor changed.
- An owned `npm run dev -- --port 3100` launch was attempted after checking that port was free. **Job `job-2` exited 1** because this repository already had a Next development lock held by PID734952. No process was stopped. Per subsequent parent instruction, the verified existing Choovie server on **http://localhost:3000** was reused. Its ownership remains unknown; it is not represented as an owned successful launch.
- Own embedded browser tabs freshly loaded localhost3000 and exposed the same Next error. Embedded viewport resizing was refused (`unsupported action frame`). Its screenshot response was inspected without printing pixels: `{base64, mediaType, width, height}`, PNG, 938×536; this unsupported-size probe is not one of the nine deliverables.
- Final responsive captures used a fresh, isolated installed **Chrome/153.0.8010.36**, headless, through CDP, with a temporary guest profile. No installed package, source, font or configuration was changed. The isolated browser was stopped and its temporary profile removed afterward; the application server was left alone.
- Each final screenshot followed a separate navigation, verified `location.href`, document readiness, visible build-error text in the framework shadow DOM, fonts readiness, finite animation completion and paint frames. No blind sleeps were used. Earlier transitional/blank probe captures were replaced, not counted as final evidence.
- CDP `Page.captureScreenshot` returned `{data}`. Actual base64 payloads were decoded directly to the assigned PNG files, never printed. These are viewport captures, not full-page images. CSS viewport equals PNG pixels at DPR1; desktop-style viewport emulation was used, not a claim of real mobile-device testing.

## Nine saved screenshots

| Guest route | 390×844 | 768×1024 | 1440×1000 |
| --- | --- | --- | --- |
| Home `/` | [home-390.png](home-390.png) | [home-768.png](home-768.png) | [home-1440.png](home-1440.png) |
| Movies `/product-type/movies` | [movies-390.png](movies-390.png) | [movies-768.png](movies-768.png) | [movies-1440.png](movies-1440.png) |
| Subscribe `/subscribe` | [subscribe-390.png](subscribe-390.png) | [subscribe-768.png](subscribe-768.png) | [subscribe-1440.png](subscribe-1440.png) |

All nine final PNGs decode correctly, match their recorded hashes and exact dimensions, and have independently verified route URLs and visible error state. Matching screenshots between routes reflect the same blocking error, not copied route evidence. [validation.json](validation.json) records the performed integrity checks; integrity verification is **not** an application QA PASS.

## Observed findings

### Blocking rendering / console / network

- **All nine document navigations: HTTP 500.** Browser logs include `Failed to load resource: the server responded with a status of 500 (Internal Server Error)`.
- Visible build error: `Module not found: Can't resolve '@vercel/turbopack-next/internal/font/google/font'` at generated `[next]/internal/font/google/sora_cd20a00e.module.css (70:8)`.
- Diagnostic detail: `next/font/google queries have exactly one entry`, including a `NextFontGoogleFontFileReplacer` / import-map failure. The displayed import trace ends at `./src/app/layout.tsx`. This is **not proof** of a missing installed package or a network outage; no root-cause repair was attempted.
- Runtime exceptions and console errors were actually collected in each capture. Counts and complete captured message excerpts are in the JSON evidence; they include the generated-font compilation failure. The error overlay identifies Next.js 16.3.8 / Turbopack.

### Overflow and visual inspection

- No document-level horizontal overflow was measured in any error capture: `scrollWidth == clientWidth` at 390, 768 and 1440 pixels. This says nothing about the unavailable Choovie layout.
- The framework error code panel has internal horizontal overflow. At 390 pixels, a PRE measured 318px client width versus 805px scroll width; parts of its filename/header were clipped. Tablet and desktop also retained internal code-panel overflow. These are framework-overlay observations, not catalog or subscription defects.
- Fresh PNG inspection confirms the error dialog, wrapped mobile error heading, clipped/scrollable diagnostic code and framework issue badge. No guest navigation, movie artwork, catalog cards, plan presentation or page footer was available for visual comparison.

### Keyboard / focus / audit scope

- Three Tab keypresses were recorded after each screenshot, without activating controls. The framework overlay received focus on Copy Error Info, related documentation and the inspector control (the last is named in the accessibility snapshot).
- All recorded samples reported `:focus-visible` with a 2px solid blue outline. This is a narrow observation about the error overlay only, not a keyboard-accessibility PASS for Choovie.
- Guest navigation/menu behavior, application focus order, focus trapping/return, contrast, semantic content, responsive composition, artwork fidelity and interactive states are **INCONCLUSIVE** because the app did not render. No automated axe/Lighthouse audit was run; accessibility snapshots and bounded DOM/focus measurements were captured instead.
- No application forms, authentication, checkout, real account, subscriptions or payment operations were exercised. No credentials or `.env` contents were inspected; no backend, DB, package, infrastructure, design, Planka or application-source changes were made. No commit or deploy was performed.

## Handoff

- Existing application URL left untouched: **http://localhost:3000** — verified Choovie process PID734952, currently an HTTP500 baseline, ownership unknown.
- Owned launch **job-2** failed; there is **no successful owned application job** to claim. No alternative backend/configuration repair or isolated application-source runner was introduced.
- Review outputs are confined to `docs/ui-evidence/baseline/`: this README, nine PNGs and the three JSON evidence files. Application tests/typecheck/build were not run: this was browser-only baseline evidence work, with PNG/URL/state/hash verification performed as recorded.
