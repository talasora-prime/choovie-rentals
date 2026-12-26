import { redirect } from "next/navigation";
import { FillOrder } from "@/components/plans/FillOrder";
import { longDate } from "@/components/plans/words";
import { listPayments } from "@/lib/account/records";
import { shelf } from "@/lib/catalog/queries";
import { dollars } from "@/lib/plans";
import { readQueue } from "@/lib/queue/queue";
import { pageMeta } from "@/lib/seo";
import { readVisitor } from "../read";
import "@/components/plans/plans.css";
import "@/components/plans/sign-up.css";

export const metadata = pageMeta({ title: "Your plan is active", path: "/subscribe/welcome", personal: true });

/** Right after paying: the receipt in one line, then the only thing left to do. */
export default async function WelcomePage() {
  const { member, live } = await readVisitor();
  if (!member || !live) redirect("/subscribe");
  const [payments, queue, titles] = await Promise.all([listPayments(member.id), readQueue(member.id), shelf({ section: "movies", sort: "popular", limit: 18 })]);
  const paid = payments.find((payment) => payment.purpose === "subscription" && payment.status === "succeeded");
  return (
    <div className="ui-wrap pl-page wl-page">
      <div className="pl-head">
        <h1 className="ui-h1">Welcome. Now fill order 1</h1>
        <div>
          <p>{live.plan.name} is active. Your box ships when order 1 and order 2 are in, {live.plan.atATime} discs each.</p>
          <p className="pl-small">
            {paid ? `You paid ${dollars(paid.amountCents)} on ${longDate(paid.createdAt)}. ` : ""}
            {live.periodEnd && !live.cancelAtPeriodEnd ? `Next payment: ${dollars(live.plan.priceCents)} on ${longDate(live.periodEnd)}.` : ""}
          </p>
        </div>
      </div>
      <FillOrder titles={titles} queue={queue} size={live.plan.atATime} />
    </div>
  );
}
