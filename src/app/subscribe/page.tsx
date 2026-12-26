import Link from "next/link";
import { MemberNotice } from "@/components/plans/MemberNotice";
import { MonthSteps, PlanAnswers, ReturnLabel } from "@/components/plans/PlanAnswers";
import { PlanShelf } from "@/components/plans/PlanShelf";
import { shelf } from "@/lib/catalog/queries";
import { checkDiscount, OFFER_CODE } from "@/lib/payments/discounts";
import { dollars, plans } from "@/lib/plans";
import { pageMeta } from "@/lib/seo";
import { readVisitor } from "./read";
import "@/components/plans/plans.css";

const [small, middle, large] = plans;

export const metadata = pageMeta({
  title: "Plans",
  description: `Rent ${small!.discsPerMonth}, ${middle!.discsPerMonth} or ${large!.discsPerMonth} discs a month by mail, from ${dollars(small!.priceCents)}. Shipping included both ways.`,
  path: "/subscribe",
});

export default async function PlansPage() {
  const { member, live, unpaid, ended } = await readVisitor();
  const [discs, offer] = await Promise.all([shelf({ section: "movies", sort: "popular", limit: 60 }), live ? null : checkDiscount(OFFER_CODE, member?.id ?? null)]);
  return (
    <div className="ui-wrap pl-page">
      <div className="pl-head">
        <h1 className="ui-h1">How many discs a month?</h1>
        <div>
          <p>Every plan works the same way. Two orders fill one box, and shipping is included both ways.</p>
          {offer?.ok ? <p><Link prefetch={false} href="/20off">{offer.discount.percentOff}% off your first month with code {offer.discount.code}</Link></p> : null}
        </div>
      </div>
      <MemberNotice live={live} unpaid={unpaid} ended={ended} />
      <PlanShelf discs={discs} current={live?.plan ?? null} discount={null} />
      <MonthSteps />
      <ReturnLabel />
      <PlanAnswers />
    </div>
  );
}
