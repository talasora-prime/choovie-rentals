# Comparing the sites

One command takes the pictures and numbers of any address and rebuilds the side-by-side sheets and tables:

```bash
npm run compare -- --base https://choovie.example --note "What this build is"
```

| Option | Meaning |
| --- | --- |
| `--base` | The address, without a path. Never fixed in the code |
| `--name` | Which column: `new` (default), `first` or `original` |
| `--title` | Slug of the title page, default `made`: it exists on all three sites |
| `--only` | `pictures`, `speed`, `sheets`, or several with commas. `sheets` needs no address |
| `--runs` | Lighthouse runs per page and size, default 3 |
| `--gentle` | For a site that is not ours: one page at a time, 8 seconds between pages, one Lighthouse run, no extra requests. Required for `original` |
| `--note` | A sentence about the build, shown in the table |
| `--notes` | A folder **outside the repo** for the visible words and controls of each page |
| `--out` | Another results folder, to try something without changing the evidence |

Pictures take about 15 seconds: pages run side by side. Speed takes about 3 minutes: 18 Lighthouse runs, one after the other, because
two at once would disturb each other. Measure a **production build**, never `next dev`, and look at the load of the machine in the table.
A page whose own styles, scripts or fonts are missing is refused, because a broken page measures very fast.
Speed needs a Chromium from `npx playwright install chromium`.

| File | What it is |
| --- | --- |
| `baseline.md` | The tables, and by hand: method, limits, what they mean |
| `baseline.json` | Every single run, with address, date, versions and machine |
| `side-by-side/` | Original, first team, new: per page at 390 and 1440 px, the first two screens |
| `shots/` | The single pictures. `shots/new/` is not in Git: each run makes it again |
| `parity.md` | What a member can see or do on the original, to tick off on the new site |

To check only our own budgets, `npm run speed -- <address>` is quicker.

Don't measure the original again without a reason. Its numbers and pictures are here, and its robots.txt does not want AI crawlers.
