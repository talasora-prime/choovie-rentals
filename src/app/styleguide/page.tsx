import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BoxMeter, BoxTray, Button, ButtonLink, Choice, DiscCase, EmptyState, FormatMark, Notice, PosterCard, SelectField, Shelf, TextField, type BoxItem } from "@/components/ui";
import { shelf } from "@/lib/catalog/queries";
import { FORMATS } from "@/lib/catalog/types";
import { StyleguideExtras } from "./extras";

export const metadata: Metadata = { title: "Styleguide", robots: { index: false } };

function Part({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <section className="ui-wrap grid grid-cols-[minmax(0,1fr)] gap-6 py-10">
      <h2 className="ui-h2">{name}</h2>
      {children}
    </section>
  );
}

/** Every shared part on one page, for the people building the site. */
export default async function Styleguide() {
  if (process.env.NODE_ENV === "production" && process.env.STYLEGUIDE !== "1") notFound();
  const [movies, shows] = await Promise.all([shelf({ section: "movies", limit: 22 }), shelf({ section: "shows", limit: 8 })]);
  const items: BoxItem[] = movies.map((title) => ({ key: title.slug, name: title.name, format: title.discs[0]?.format ?? "Blu-Ray", posterKey: title.posterKey, posterColor: title.posterColor }));
  const orders = [
    { title: "Order 1", size: 6, discs: items.slice(0, 6), note: "Placed" },
    { title: "Order 2", size: 6, discs: items.slice(6, 10), note: "4 of 6" },
  ];
  const big = [
    { title: "Order 1", size: 8, discs: items.slice(0, 8), note: "Placed" },
    { title: "Order 2", size: 8, discs: items.slice(8, 11), note: "3 of 8" },
  ];
  return (
    <>
      <div className="pt-6">
        <h1 className="ui-wrap ui-h1 pb-8">The shelf</h1>
        <Shelf titles={movies} faceOut={new Set([0, 3, 6, 9, 11, 14].map((i) => movies[i]?.slug ?? ""))} label="Newest discs" sizes="(max-width: 800px) 195px, 18.5vw" priority={3} />
      </div>
      <Part name="Box">
        <div className="grid items-start gap-10 lg:grid-cols-2">
          <BoxTray orders={orders} label="Your box" onEmptyHref="#" />
          <BoxTray orders={big} label="Your box of 16" />
        </div>
        <div className="flex flex-wrap items-end gap-8"><BoxMeter orders={orders} label="Your box" /><BoxMeter orders={big} label="Your box" /></div>
      </Part>
      <Part name="Poster grid">
        <div className="ui-grid">{[...movies.slice(0, 6), ...shows.slice(0, 4)].map((title) => <PosterCard key={title.slug} title={title} sizes="(max-width: 480px) 46vw, 200px" note={title.slug === "made" ? "Out of stock now" : undefined} />)}</div>
      </Part>
      <Part name="Disc case and formats">
        <div style={{ height: 460, "--spine": "46px" } as React.CSSProperties}>{movies[1] ? <DiscCase title={movies[1]} format="4K UHD" sizes="310px" /> : null}</div>
        <p className="flex flex-wrap gap-6">{FORMATS.map((format) => <FormatMark key={format} format={format} label />)}</p>
      </Part>
      <Part name="Buttons">
        <div className="flex flex-wrap items-center gap-4">
          <Button look="primary">Add to queue</Button><Button>See plans</Button><Button look="quiet">Move to top</Button><Button look="danger">Cancel plan</Button>
          <Button look="primary" busy>Placing order</Button><Button disabled>Out of stock</Button><ButtonLink href="#" size="sm">Small link</ButtonLink>
        </div>
      </Part>
      <Part name="Fields">
        <div className="grid max-w-xl gap-6">
          <TextField label="Email" type="email" hint="We send your order updates here." />
          <TextField label="ZIP code" defaultValue="5320" error="Enter a 5-digit ZIP code." />
          <SelectField label="Sort by"><option>Newest</option><option>Name</option></SelectField>
          <div><Choice label="4K UHD" note="212" defaultChecked /><Choice label="Blu-ray" note="298" /></div>
        </div>
      </Part>
      <Part name="Messages">
        <Notice title="Your box ships when order 2 is in" action={<Button size="sm">Fill order 2</Button>}>Order 1 is placed. You have one order left this month.</Notice>
        <Notice tone="good" title="Box 1042 is on its way" />
        <Notice tone="warn" title="Return your discs by January 28">Drop the box in any blue USPS mailbox.</Notice>
        <Notice tone="bad" title="The order was not placed">One disc was just rented by someone else. Choose another and try again.</Notice>
        <EmptyState title="Your queue is empty" action={<Button look="primary">Browse movies</Button>}>Add the discs you want to see. We send them in this order.</EmptyState>
        <StyleguideExtras />
      </Part>
    </>
  );
}
