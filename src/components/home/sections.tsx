import Link from "next/link";
import { QueueSlot } from "@/components/site/QueueSlot";
import { dayText, plural, runtimeText, splitDiscLabel } from "@/components/site/format";
import { COMING_SOON, MOVIES, SHOWS } from "@/components/site/nav";
import { BoxMeter, BoxTray, type BoxItem } from "@/components/ui/Box";
import { ButtonLink } from "@/components/ui/Button";
import { FormatMark } from "@/components/ui/FormatMark";
import { Poster } from "@/components/ui/Poster";
import { PosterCard } from "@/components/ui/PosterCard";
import { DiscCase, Shelf, Spine } from "@/components/ui/Shelf";
import { ShelfArrows } from "@/components/ui/ShelfArrows";
import type { TitleCard } from "@/lib/catalog/types";
import { dollars, plans } from "@/lib/plans";
import { boxesPerMonth, LABEL_FEE_CENTS, LABEL_FEE_DAY, ORDERS_PER_BOX, PURCHASE_DAY, REMINDER_DAY, RETURN_DAY, RETURN_WINDOW_STARTS } from "@/lib/rentals/rules";
import { BoxFill } from "./BoxFill";
import type { Home } from "./data";

const toItem = (title: TitleCard): BoxItem => ({ key: title.slug, name: title.name, format: title.discs[0]?.format ?? "Blu-Ray", posterKey: title.posterKey, posterColor: title.posterColor });
/** Which discs of the first shelf turn their front to you. Uneven on purpose, like a shelf someone uses. */
const FACE_OUT = [0, 3, 6, 10, 13, 17, 20, 24];

export function Hero({ titles }: { titles: TitleCard[] }) {
  const cheapest = Math.min(...plans.map((plan) => plan.priceCents));
  return (
    <section className="home-hero">
      <div className="ui-wrap home-hero-text">
        <h1 className="ui-h1">4K and <span className="whitespace-nowrap">Blu-ray</span> rentals by mail.</h1>
        <div>
          <p>Pick your discs, fill a box, and we mail it to you from Milwaukee. Shipping included both ways.</p>
          <ButtonLink href="/subscribe" look="primary">See plans from {dollars(cheapest)}</ButtonLink>
        </div>
      </div>
      {titles.length ? <Shelf titles={titles} faceOut={new Set(FACE_OUT.flatMap((index) => titles[index]?.slug ?? []))} label="Movies on our shelf" priority={2} /> : null}
    </section>
  );
}

export function HowItWorks({ discs }: { discs: TitleCard[] }) {
  const sizes = [...new Set(plans.map((plan) => plan.atATime))].sort((a, b) => a - b).join(" or ");
  const orders = [0, 1].map((order) => ({ title: `Order ${order + 1}`, size: 6, discs: discs.slice(order * 6, order * 6 + 6).map(toItem), note: "6 of 6" }));
  return (
    <section aria-labelledby="how">
      <BoxFill>
        <div>
          <h2 id="how" className="ui-h2">Two orders fill a box</h2>
          <ol className="home-steps">
            <li><strong>Fill your Movie Queue</strong>Add the discs you want to see, in the order you want them.</li>
            <li><strong>Place order 1</strong>{sizes} discs, depending on your plan. They wait in your box.</li>
            <li><strong>Place order 2</strong>Now the box is full, and it ships. USPS takes 2-5 business days.</li>
            <li><strong>Watch, then mail it back</strong>In the same box, with the return label inside.</li>
          </ol>
        </div>
        {discs.length ? <BoxTray orders={orders} label="A full box: two orders of 6 discs" /> : null}
      </BoxFill>
    </section>
  );
}

function Head({ id, title, href, link }: { id: string; title: string; href: string; link: string }) {
  return <div className="home-head"><h2 id={id} className="ui-h2">{title}</h2><Link href={href} prefetch={false}>{link}</Link></div>;
}

/** One film large, the rest beside it. */
export function NewOn4k({ titles }: { titles: TitleCard[] }) {
  const [lead, ...rest] = titles;
  if (!lead) return null;
  const facts = [lead.year, lead.rating, runtimeText(lead.runtimeMinutes)].filter(Boolean).join(", ");
  return (
    <section className="ui-wrap home-uhd" aria-labelledby="uhd">
      <Head id="uhd" title="New on 4K" href={`${MOVIES}?format=4k`} link="All 4K movies" />
      <div className="home-uhd-grid">
        <article className="home-lead">
          <DiscCase title={lead} format="4K UHD" sizes="(max-width: 899px) 60vw, 380px" />
          <div>
            <h3><Link href={`/product/${lead.slug}`} prefetch={false}>{lead.name}</Link></h3>
            <p className="home-facts">{facts}</p>
            {lead.synopsis ? <p>{lead.synopsis}</p> : null}
            <div className="home-lead-add"><QueueSlot title={lead} look="button" /></div>
          </div>
        </article>
        <div className="ui-grid">
          {rest.slice(0, 8).map((title) => <PosterCard key={title.slug} title={title} sizes="(max-width: 480px) 45vw, (max-width: 899px) 24vw, 180px" action={<QueueSlot title={title} />} />)}
        </div>
      </div>
    </section>
  );
}

/** Spines only, with a divider for every decade, as in a shop. */
export function Decades({ decades }: { decades: Home["decades"] }) {
  if (decades.length < 2) return null;
  return (
    <section className="home-decades" aria-labelledby="decades">
      <div className="ui-wrap"><h2 id="decades" className="ui-h2">Pick a decade</h2></div>
      <div className="ui-shelf">
        <ul className="ui-shelf-row" aria-label="Movies by decade" tabIndex={0}>
          {decades.flatMap(({ year, count, titles }) => [
            <li key={year} className="home-divider"><Link href={`${MOVIES}?decade=${year}`} prefetch={false}><b>{year}s</b><small>{plural(count, "movie")}</small></Link></li>,
            ...titles.map((title) => (
              <li key={title.slug} className="ui-disc"><Link href={`/product/${title.slug}`} prefetch={false} aria-label={title.name}><Spine name={title.name} format={title.discs[0]?.format ?? "Blu-Ray"} color={title.posterColor} /></Link></li>
            )),
          ])}
        </ul>
        <div className="ui-ledge" aria-hidden="true" />
        <ShelfArrows />
      </div>
    </section>
  );
}

/** Seasons as the box sets they are: a front and one spine for every disc. */
export function ShowSets({ sets }: { sets: Home["sets"] }) {
  if (!sets.length) return null;
  return (
    <section className="ui-wrap" aria-labelledby="shows">
      <Head id="shows" title="Shows, disc by disc" href={SHOWS} link="All shows" />
      <p className="home-lede">A season comes on several discs. Each disc takes one place in your order.</p>
      <ul className="home-sets">
        {sets.map(({ key, season, discs }) => (
          <li key={key}>
            <Link href={`/product/${discs[0]!.slug}`} prefetch={false}>
              <span className="home-set" aria-hidden="true">
                <Poster posterKey={discs[0]!.posterKey} color={discs[0]!.posterColor} alt="" sizes="(max-width: 899px) 180px, 15vw" />
                {discs.slice(0, 4).map((disc) => <Spine key={disc.slug} name={splitDiscLabel(disc.discLabel).disc} format={disc.discs[0]?.format ?? "Blu-Ray"} color={disc.posterColor} />)}
              </span>
              <strong>{discs[0]!.name}</strong>
              <span className="home-facts">{season}, {plural(discs.length, "disc")}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Dates first: a list, not another row of posters. */
export function ComingSoonList({ titles }: { titles: TitleCard[] }) {
  if (!titles.length) return null;
  const dated = titles.some((title) => title.releaseDate);
  return (
    <section className="ui-wrap home-soon" aria-labelledby="soon">
      <div>
        <h2 id="soon" className="ui-h2">Coming soon</h2>
        <p className="home-lede">Add a disc to your queue before it is out.</p>
        <Link href={COMING_SOON} prefetch={false} className="home-more">All coming soon</Link>
      </div>
      <ul data-dated={dated}>
        {titles.map((title) => (
          <li key={title.slug}>
            {!dated ? null : title.releaseDate ? <time dateTime={title.releaseDate}>{dayText(title.releaseDate, true)}</time> : <span className="home-nodate">Date to follow</span>}
            <Poster posterKey={title.posterKey} color={title.posterColor} alt="" sizes="60px" />
            <div>
              <h3><Link href={`/product/${title.slug}`} prefetch={false}>{title.name}</Link></h3>
              <p>{title.discs.map((disc) => <FormatMark key={disc.format} format={disc.format} />)}</p>
            </div>
            <QueueSlot title={title} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Plans({ discs }: { discs: TitleCard[] }) {
  const items = discs.map(toItem);
  return (
    <section className="ui-wrap" aria-labelledby="plans">
      <h2 id="plans" className="ui-h2">How many discs a month?</h2>
      <ul className="home-plans">
        {plans.map((plan) => {
          const boxes = boxesPerMonth(plan);
          const orders = [0, 1].map((order) => ({ title: `Order ${order + 1}`, size: plan.atATime, note: `${plan.atATime} discs`, discs: Array.from({ length: plan.atATime }, (_, index) => items[(order * plan.atATime + index) % items.length]).filter((item) => item !== undefined) }));
          return (
            <li key={plan.slug}>
              <h3>{plan.name}{plan.popular ? <small>Popular</small> : null}</h3>
              <p className="home-price"><b>{dollars(plan.priceCents)}</b> a month</p>
              <p><strong>{plan.discsPerMonth} discs a month</strong></p>
              <p className="home-facts">{plan.ordersPerMonth} orders of {plan.atATime}, {plural(boxes, "box", "boxes")} of {plan.atATime * ORDERS_PER_BOX}</p>
              <div className="home-boxes">{Array.from({ length: boxes }, (_, index) => <BoxMeter key={index} orders={orders} label={`Box ${index + 1}`} />)}</div>
            </li>
          );
        })}
      </ul>
      <ButtonLink href="/subscribe" look="primary">Compare the plans</ButtonLink>
    </section>
  );
}

/** The return rule on one line of days, to scale. Numbers come from the rules themselves. */
export function Returns() {
  const days: { day: number; text: string }[] = [
    { day: 0, text: "Your box is delivered" },
    { day: REMINDER_DAY, text: "We remind you by email" },
    { day: RETURN_DAY, text: "Return date. New boxes wait until USPS scans your return" },
    { day: LABEL_FEE_DAY, text: `No scan yet: we send a new label for ${dollars(LABEL_FEE_CENTS)}` },
    { day: PURCHASE_DAY, text: "Not back: the discs count as purchased, at replacement cost" },
  ];
  return (
    <section className="ui-wrap home-returns" aria-labelledby="returns">
      <h2 id="returns" className="ui-h2">Mail your discs back within {RETURN_DAY} days</h2>
      <ol>
        {days.map(({ day, text }) => <li key={day} data-main={day === RETURN_DAY || undefined} style={{ "--day": day } as React.CSSProperties}><b>{day ? `Day ${day}` : "Delivery"}</b>{text}</li>)}
      </ol>
      <p>We always email before any charge. This applies to orders shipped on or after {dayText(RETURN_WINDOW_STARTS)}. <Link href="/faq">Read the common questions</Link></p>
    </section>
  );
}
