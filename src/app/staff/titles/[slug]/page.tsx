import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addFormatAction, hideTitleAction, posterAction } from "@/app/staff/_actions/stock";
import { ActionForm } from "@/components/staff/ActionForm";
import { Facts, StaffHead } from "@/components/staff/parts";
import { DiscPanel } from "@/components/staff/titles/DiscPanel";
import { PosterForm } from "@/components/staff/titles/PosterForm";
import { QuickAction } from "@/components/staff/titles/StaffAction";
import { partOf } from "@/components/staff/titles/Stock";
import "@/components/staff/titles/titles.css";
import { ButtonLink } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { Poster } from "@/components/ui/Poster";
import { isComingSoon, releaseDay } from "@/lib/catalog/release";
import { FORMAT_LABEL, FORMATS } from "@/lib/catalog/types";
import { normalizeDiscCode } from "@/lib/rentals/codes";
import { requireStaff } from "@/lib/staff/access";
import { dayText } from "@/lib/staff/format";
import { one, type Search } from "@/lib/staff/paging";
import { readTitle } from "@/lib/staff/stock";

export const metadata: Metadata = { title: "Title and stock" };

export default async function TitlePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Search> }) {
  await requireStaff();
  const title = await readTitle((await params).slug);
  if (!title) notFound();
  const search = await searchParams;
  const found = normalizeDiscCode(one(search, "copy"));
  const copy = found ? title.discs.flatMap((disc) => disc.copies).find((item) => item.code === found) : undefined;
  const missing = FORMATS.filter((format) => !title.discs.some((disc) => disc.format === format));
  const inShop = !title.hidden && Boolean(title.posterKey);
  const day = releaseDay(title.releaseDate);
  return (
    <>
      <StaffHead
        title={title.name}
        trail={[{ href: "/staff/titles", label: "Titles and stock" }]}
        action={
          <div className="st-row">
            <ButtonLink size="sm" href={`/staff/titles/${title.slug}/edit`}>Edit facts</ButtonLink>
            <QuickAction key={String(title.hidden)} action={hideTitleAction} undoAction={hideTitleAction} values={{ titleId: title.id, hidden: title.hidden ? "no" : "yes" }} button={title.hidden ? "Put back in the shop" : "Hide from the shop"} />
          </div>
        }
      >
        {[title.year, partOf(title), title.rating, title.runtimeMinutes ? `${title.runtimeMinutes} min` : null].filter(Boolean).join(", ")}
      </StaffHead>
      <div className="cat-notes">
        {copy ? <Notice title={`${copy.code} is ${copy.status}${copy.box ? `, box ${copy.box}` : ""}`}>{copy.note ? `Reason: ${copy.note}` : "The copy you scanned is marked in the list."}</Notice> : null}
        {title.hidden ? <Notice tone="warn" title="Hidden from the shop">Visitors can&apos;t find or open this title. Orders and boxes that already have it stay as they are.</Notice> : null}
        {!title.hidden && !title.posterKey ? <Notice tone="warn" title="Not in the shop: no poster">The shop lists a title only when it has a poster. <a className="st-link" href="#poster-file">Add it here</a>.</Notice> : null}
        {one(search, "added") ? <Notice title={`${title.name} is added`}><Link className="st-link" href={`/staff/titles/${title.slug}/labels`}>Print the labels</Link> for its copies{title.posterKey ? "." : ", then add its poster."}</Notice> : null}
      </div>
      <div className="st-split">
        <div>
          {title.discs.map((disc) => <DiscPanel key={disc.id} disc={disc} slug={title.slug} found={found} />)}
          {title.discs.length === 0 ? <Notice tone="warn" title="No disc yet">Add the format you have, then its copies.</Notice> : null}
          {missing.length ? (
            <section className="st-panel cat-disc">
              <h2 className="st-h2">Add a format</h2>
              <ActionForm action={addFormatAction} values={{ titleId: title.id }} button="Add format" row>
                <SelectField label="Format" name="format">{missing.map((format) => <option key={format} value={format}>{FORMAT_LABEL[format]}</option>)}</SelectField>
                <TextField label="Replacement cost" name="cost" inputMode="decimal" placeholder="$24.99" required />
              </ActionForm>
            </section>
          ) : null}
        </div>
        <aside className="cat-side" aria-label="Facts">
          <Poster posterKey={title.posterKey} color={title.posterColor} alt={title.posterKey ? `Poster of ${title.name}` : title.name} sizes="150px" />
          <PosterForm action={posterAction} titleId={title.id} has={Boolean(title.posterKey)} />
          <Facts
            rows={[
              ["Kind", title.kind === "show" ? "TV disc" : "Movie"], ["Label", title.label], ["Release day", day ? dayText(day) : null], ["Coming soon", isComingSoon(title) ? "Yes, not rentable yet" : null],
              ["Director", title.director], ["Cast", title.cast.join(", ")], ["Genres", title.genres.join(", ")], ["Episodes", title.episodes], ["Facts from", title.source === "tmdb" ? "TMDB" : title.source === "choovie" ? "Choovie staff" : "Our own list"],
            ]}
          />
          <div>
            {inShop ? <Link className="st-link" href={`/product/${title.slug}`}>See it in the shop</Link> : null}
          </div>
        </aside>
      </div>
    </>
  );
}
