# Choovie visual-review capture evidence

## Scope and technique

View-only review of signed-in Figma file `3B2dESKi8IMStOWX7wgm7I`, using `computer_tab list(browser:extension)`, fresh `computer_observe`, and `computer_act` (including DOM-backed selection/geometry inspection). No Figma document, export settings, Planka, website source, backend, credentials, or infrastructure changes. Native frame PNG exports were downloaded through the inspector's **existing** Export buttons, then copied byte-for-byte into this directory. These are full-frame exports, not canvas screenshots or reconstructed designs.

Initial authorized target: `browser-tab:ext:876404700`. Subscription identity was confirmed from visible canvas pricing/checkout/auth context, sidebar and selected frame inspector, **not** the initial stale `node-id=567-6345` URL. Accessibility snapshots sometimes lagged the pixels/DOM; current DOM selection, dimensions and export label were cross-checked before exporting.

## Saved reference inventory

| Evidence | Figma source / selected node | Inspector dimensions | Actual PNG dimensions | Provenance |
| --- | --- | --- | --- | --- |
| `home-desktop.png` | [Homepage node 71:1517](https://www.figma.com/design/3B2dESKi8IMStOWX7wgm7I/Choovie?node-id=71-1517) — controller-reported export node; not freshly reselected in this review | Not rechecked live | 1440 × 3661 | Existing file is SHA-256-identical to `/home/elmo/Downloads/Choovie/HOMEPAGE - desktop.png`; both decoded and dimensions verified. |
| `home-mobile.png` | Homepage; exact mobile node not independently verified in this review | Not rechecked live | 390 × 7049 | Existing file is SHA-256-identical to `/home/elmo/Downloads/Choovie/HOMEPAGE — Mobile.png`; both decoded and dimensions verified. |
| `subscribe-desktop.png` | [SUBSCRIBE - desktop, node 529:11488](https://www.figma.com/design/3B2dESKi8IMStOWX7wgm7I/Choovie?node-id=529-11488) on Subscription page (page 54:2829 supplied in task) | 1440 × 2118 (Hug) | 1440 × 2118 | Freshly selected native main pricing frame; existing `Export SUBSCRIBE - desktop` PNG button. Download `/home/elmo/Downloads/SUBSCRIBE - desktop.png`. |
| `subscribe-mobile.png` | [SUBSCRIBE— Mobile, node 529:11589](https://www.figma.com/design/3B2dESKi8IMStOWX7wgm7I/Choovie?node-id=529-11589) on Subscription page | 390 × 2415.8 (Hug) | 390 × 2416 | Fresh DOM-confirmed selection, dimensions and existing `Export SUBSCRIBE— Mobile` PNG button (visible setting 1x PNG). Download `/home/elmo/Downloads/SUBSCRIBE— Mobile.png`. Fractional frame height rasterized to 2416 pixels. |

All four saved images were opened for visual inspection. Subscribe exports show the promotional hero, main three-plan pricing comparison, tier information and footer—not GET THIS PLAN, checkout, payment or auth frames. Desktop pricing is three columns; mobile pricing is stacked. The middle plan carries the Popular badge. Homepage desktop/mobile files contain the hero, featured collections, subscription strip, FAQ and footer. Existing mobile poster fallback/loading appearances were preserved rather than repaired or invented.

## Integrity (SHA-256)

```text
home-desktop.png       edea6d2bbede4d8e7c7b9ff3bc715b3c4cca290e5ee1114871362f500f7b4354
home-mobile.png        6e8cd059962358e8642f4e017660c56ab1f25913ea03f4e8206183c4d5dece68
subscribe-desktop.png  5f64c77c40bcaba127b8d0d36d2a11693c3a9f53169d3b8e37746a03f51e1dec
subscribe-mobile.png   d1d1d09fe8e27b797df760181dc4fbe1ec795694e3ee4b1bfd1a671ad0c98dd3
```

## Movies capture gap — not complete

`movies-desktop.png` and `movies-mobile.png` were **not obtained** and were not fabricated or substituted with Subscription screenshots.

On the original target, selecting `MOVIES (ready for checking)` changed the page button's `aria-current` but fresh screenshots and layer inventory still showed Subscription. The selected frame URL remained `529-11589`; this was not treated as Movies evidence. Figma displayed `Some changes won't be synced until Figma is able to reconnect.` Repeated page activation did not establish a Movies canvas. Page-name editing was entered accidentally during navigation and immediately escaped without typing or changing the name.

The controller supplied previously verified Movies **page** node `4:5` and authorized a separate recovery tab, preserving the original tab. Opened `browser-tab:ext:876404703` at <https://www.figma.com/design/3B2dESKi8IMStOWX7wgm7I/Choovie?node-id=4-5&p=f>. Its first fresh observation was a blank white loading view, not Movies evidence. The next exact authorized observation returned:

```text
observe failed: extension command cdp timed out
```

Browser work stopped at that error. No alternate HTTP/API/MCP, token, first-origin gate or access-control workaround was used. The recovery tab was left untouched after failure. No main Movies frame node or dimensions are claimed. Homepage live-node verification also remains incomplete; only original-file equality, dimensions and actual image contents were independently verified here.

## Movies evidence correction retry — blocked

At `2026-10-23T22:19:14Z` (UTC receipt time), the fresh authorized-browser discovery call `computer_tab({op:"list", browser:"extension"})` had returned exactly:

```text
REFUSED: the Empryo extension is not connected, so the user's own Chrome cannot be reached. Install it from Settings → Computer use, or pass browser:"chrome" to drive the managed profile instead.
```

No browser page observation was possible in this retry. No stale tab URL was treated as page identity, and no Movies source frame, inspector dimensions, PNG dimensions or successful export is claimed. A filesystem existence check at that receipt time returned `false` for both `docs/figma/movies-desktop.png` and `docs/figma/movies-mobile.png`.

Browser work stopped at this refusal. No managed-profile substitution, API/HTTP/MCP fallback, credential inspection, extension installation, browser/server configuration change or design edit was attempted. Restoring the signed-in browser extension connection is required before authorized Movies capture can proceed. **The missing-reference FAIL remains unresolved.** Existing application fidelity, interaction and accessibility results remain inconclusive; baseline screenshots and recorded hashes were not revalidated in this retry. No application checks, source edits, commits or deploys were performed.

## Verification boundary

Pillow decoded/verified the PNG files and measured their dimensions; SHA-256 checks established original/copy equality. No application tests/build/lint were run: this was evidence-only work, not website implementation or integrated fidelity validation.
