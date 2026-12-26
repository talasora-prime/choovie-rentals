import Link from "next/link";
import { listTitles, shelf } from "@/lib/catalog/queries";
import type { CatalogQuery } from "@/lib/catalog/types";
import { plural } from "@/components/site/format";
import { MOVIES } from "@/components/site/nav";
import { PosterGrid } from "./Results";
import { chipsOf, clearAll, hrefOf, type View } from "./state";

/** Nothing matches: say which filter is in the way, and show what is closest. */
export async function NoResults({ query, path, view }: { query: CatalogQuery; path: string; view: View }) {
  const chips = chipsOf(query);
  const tries = await Promise.all(chips.slice(0, 6).map(async (chip) => ({ chip, page: await listTitles({ ...chip.without, pageSize: 5 }) })));
  const open = tries.filter(({ page }) => page.total > 0).sort((a, b) => a.page.total - b.page.total);
  const best = open[0];
  const items = best ? best.page.items : await shelf({ section: query.section, sort: "popular", limit: 5 });
  // Words without one filter that is in the way: then the words are the problem.
  const onlyWords = Boolean(query.q) && !open.some(({ chip }) => chip.key !== "s");
  return (
    <div className="cat-none">
      <h2>{onlyWords ? `No titles match “${query.q}”` : chips.length ? "No disc has all of that" : "Nothing here yet"}</h2>
      {onlyWords ? <p>Check the spelling, or <Link prefetch={false} href={MOVIES}>browse all movies</Link>.</p> : null}
      {open.length && !onlyWords ? (
        <>
          <p>Take one filter away:</p>
          <ul>
            {open.map(({ chip, page }) => (
              <li key={chip.key}><Link href={hrefOf(path, chip.without, view)} scroll={false} prefetch={false} className="ui-btn ui-btn-secondary ui-btn-sm">Without {chip.label}: {plural(page.total, "title")}</Link></li>
            ))}
          </ul>
        </>
      ) : chips.length && !onlyWords ? (
        <p>These choices don’t go together. <Link href={hrefOf(path, clearAll(query), view)} scroll={false} prefetch={false}>Clear them all</Link> and start with one.</p>
      ) : null}
      {items.length ? (
        <section>
          <h3>{best && !onlyWords ? `Closest: without ${best.chip.label}` : "On the shelf now"}</h3>
          <PosterGrid titles={items} />
        </section>
      ) : null}
    </div>
  );
}
