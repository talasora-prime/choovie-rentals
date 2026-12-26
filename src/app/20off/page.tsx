import { ButtonLink, Notice } from "@/components/ui";
import { MemberNotice } from "@/components/plans/MemberNotice";
import { MonthSteps, PlanAnswers, ReturnLabel } from "@/components/plans/PlanAnswers";
import { PlanShelf } from "@/components/plans/PlanShelf";
import { shelf } from "@/lib/catalog/queries";
import { checkDiscount, OFFER_CODE } from "@/lib/payments/discounts";
import { pageMeta } from "@/lib/seo";
import { readVisitor } from "../subscribe/read";
import "@/components/plans/plans.css";

export async function generateMetadata() {
  const offer = await checkDiscount(OFFER_CODE, null);
  if (!offer.ok) return pageMeta({ title: "Plans", path: "/subscribe" });
  return pageMeta({
    title: `${offer.discount.percentOff}% off your first month`,
    description: `Start any Choovie plan with ${offer.discount.percentOff}% off the first month. Then the normal price. Shipping included both ways.`,
    path: "/20off",
  });
}

/** The offer page of the original site. The code decides on the server whether the offer still runs, and for whom. */
export default async function OfferPage() {
  const { member, live, unpaid, ended } = await readVisitor();
  const [discs, offer] = await Promise.all([shelf({ section: "movies", sort: "popular", limit: 60 }), checkDiscount(OFFER_CODE, member?.id ?? null)]);
  const discount = offer.ok && !live ? offer.discount : null;
  return (
    <div className="ui-wrap pl-page">
      <div className="pl-head">
        <h1 className="ui-h1">{offer.ok ? `${offer.discount.percentOff}% off your first month` : "How many discs a month?"}</h1>
        <div>
          {discount ? (
            <>
              <p>Choose a plan and code {discount.code} is applied for you. From the second month you pay the normal price.</p>
              <p className="pl-small">Works once for each member. Cancel in My Account and your plan ends with the month you paid for.</p>
            </>
          ) : live ? (
            <p>This offer is for starting a plan, and you have one already.</p>
          ) : (
            <p>Every plan works the same way. Two orders fill one box, and shipping is included both ways.</p>
          )}
        </div>
      </div>
      {offer.ok || live ? null : (
        <Notice tone="warn" title={member ? "You can't use this offer" : "This offer has ended"} action={<ButtonLink href="/subscribe" size="sm">See the plans</ButtonLink>}>
          {member ? offer.error : "The plans below have their normal price."}
        </Notice>
      )}
      <MemberNotice live={live} unpaid={unpaid} ended={ended} />
      <PlanShelf discs={discs} current={live?.plan ?? null} discount={discount} />
      <MonthSteps />
      <ReturnLabel />
      <PlanAnswers />
    </div>
  );
}
