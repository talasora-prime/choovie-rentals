// What asks for attention on a member's page, and which members wait for a return. The lists and the member itself are in people.ts.
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { boxes } from "@/db/schema";
import { now } from "@/lib/clock";
import { dollars } from "@/lib/plans";
import { lastArrival } from "@/lib/rentals/arrivals";
import { returnView } from "@/lib/rentals/rules";
import { dayText } from "./format";
import type { MemberDetail } from "./people";

/** Members whose new boxes wait because a return is late, with those boxes. */
export async function pausedForReturns(at: Date = now()): Promise<Map<string, number[]>> {
  const rows = await db().select({ box: boxes, lastArrivalAt: lastArrival }).from(boxes).where(inArray(boxes.status, ["delivered", "returning"]));
  const late = rows.filter(({ box, lastArrivalAt }) => returnView({ ...box, lastArrivalAt }, at).pausesShipping).map(({ box }) => box);
  return new Map([...Map.groupBy(late, (box) => box.memberId)].map(([memberId, list]) => [memberId, list.map((box) => box.number)]));
}

export type MemberNote = { tone: "warn" | "bad"; title: string; text: string; href?: string; link?: string };

/** Things a person should act on or know before promising anything, most urgent first. Empty when all is well. */
export function memberNotes(member: MemberDetail): MemberNote[] {
  const notes: MemberNote[] = [];
  const { live, subscription } = member.rentals;
  for (const box of live.filter((one) => one.returns.pausesShipping)) {
    notes.push({
      tone: "bad", title: box.returns.partlyBack ? `Shipping paused: discs are missing from box ${box.number}` : `Shipping paused: box ${box.number} is late`, href: `/staff/boxes/${box.number}`, link: `Open box ${box.number}`,
      text: `The return date was ${dayText(box.returns.dueDay!)}. New boxes wait until ${box.returns.partlyBack ? "the rest is back, or you mark it as lost" : "USPS scans the return"}. It is day ${box.returns.daysOut} after delivery.`,
    });
  }
  const failed = member.fees.filter((fee) => fee.status === "failed");
  if (failed.length) notes.push({ tone: "bad", title: failed.length === 1 ? "A fee could not be charged" : `${failed.length} fees could not be charged`, text: `Together ${dollars(failed.reduce((sum, fee) => sum + fee.amountCents, 0))}.`, href: "/staff/fees?view=failed", link: "Open failed fees" });
  const undecided = member.fees.filter((fee) => fee.status === "pending");
  if (undecided.length) notes.push({ tone: "warn", title: undecided.length === 1 ? "A fee waits for your decision" : `${undecided.length} fees wait for your decision`, text: "Nothing is charged before you decide and the member has the email.", href: "/staff/fees", link: "Open fees" });
  // Payments are newest first, so an older failure that was paid later is not a problem any more.
  if (member.payments.find((payment) => payment.purpose === "subscription")?.status === "failed") notes.push({ tone: "bad", title: "The last plan payment failed", text: "The daily job tries again on the next days." });
  for (const box of live.filter((one) => one.status === "open" && one.singleRequestedAt && !one.shipSingle)) {
    notes.push({ tone: "warn", title: `Asked to ship box ${box.number} with one order`, text: `Asked on ${dayText(box.singleRequestedAt!)}.`, href: `/staff/boxes/${box.number}`, link: `Open box ${box.number}` });
  }
  for (const issue of member.issues.filter((one) => one.status === "open")) {
    notes.push({ tone: "warn", title: `Damage reported: ${issue.title}`, text: `${issue.note ? `"${issue.note}" ` : ""}A free replacement goes into the next box.` });
  }
  if (subscription?.cancelAtPeriodEnd) notes.push({ tone: "warn", title: "The plan is ending", text: `${subscription.periodEnd ? `Last day ${dayText(subscription.periodEnd)}. ` : ""}The same return dates apply after that.` });
  const lost = member.emails.filter((email) => email.status === "failed").length;
  if (lost) notes.push({ tone: "warn", title: lost === 1 ? "An email could not be sent" : `${lost} emails could not be sent`, text: "Open it below to see why and to send it again." });
  return notes.sort((a, b) => Number(a.tone === "warn") - Number(b.tone === "warn"));
}
