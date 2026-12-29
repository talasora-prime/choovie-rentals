// What needs a person now, the most urgent first. Today shows one line and one button for each.
import type { ShortBox, StuckBox, Today } from "./boxes";
import { timeText } from "./format";
import type { ServerState } from "./server-check";

export type TaskSign = "job" | "ready" | "packed" | "waiting" | "email" | "card" | "label" | "returning" | "arriving" | "fee" | "missing";
/** `about`: the boxes or members it is about. Without a list of their own the names are the links, and there is no button. */
export type Task = { key: string; sign: TaskSign; tone: "plain" | "warn" | "bad"; title: string; why: string; go: { label: string; href: string } | null; about?: { href: string; label: string }[] };

export type Waiting = {
  today: Today;
  first: { ready: number | null; packed: number | null };
  newLabels: ShortBox[];
  lost: ShortBox[];
  stuck: StuckBox[];
  server: ServerState;
  renewals: { memberId: string; member: string; tries: number; givenUp: boolean }[];
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const boxPage = (number: number | null, list: string) => (number === null ? list : `/staff/boxes/${number}`);
const boxLinks = (boxes: ShortBox[] | StuckBox[]) => boxes.map(({ number, member }) => ({ href: `/staff/boxes/${number}`, label: `Box ${number}, ${member}` }));

/** One box opens at once. Several have their names in the line, and the list they are in. */
const oneOrList = (boxes: (ShortBox | StuckBox)[], view: string) => (boxes.length === 1 ? { label: "Open box", href: `/staff/boxes/${boxes[0]!.number}` } : { label: "Open list", href: `/staff/orders?view=${view}` });

export function tasksFor({ today, first, newLabels, lost, stuck, renewals, server }: Waiting): Task[] {
  const { job, ready, priority, packed, singleRequests, failedEmails, failedFees, returning, arriving, pendingFees, missing } = today;
  // A lost return is on its way back for USPS, but nobody can check it in.
  const comingBack = returning - lost.length;
  const all: (Task | false)[] = [
    server.problems.length > 0 && { key: "server", sign: "job", tone: "bad", title: "The server needs a look", why: `${server.problems.join(". ")}. Tell whoever looks after the server.`, go: { label: "Open jobs", href: "/staff/jobs" } },
    server.silent && { key: "server-silent", sign: "job", tone: "warn", title: "The server check has stopped", why: `It last ran on ${timeText(server.at!)}. Tell whoever looks after the server.`, go: { label: "Open jobs", href: "/staff/jobs" } },
    job.late && { key: "job", sign: "job", tone: "bad", title: "The daily job is late", why: `${job.last ? `It last finished on ${timeText(job.last)}.` : `Its first run was due${job.due ? ` on ${timeText(job.due)}` : ""}.`} Reminders, renewals and fees wait for it.`, go: { label: "Open jobs", href: "/staff/jobs" } },
    ready > 0 && { key: "ready", sign: "ready", tone: "plain", title: `Pack ${count(ready, "box", "boxes")}`, why: priority ? `${priority} by Priority Mail: ${priority === 1 ? "it comes" : "they come"} first. Then the longest wait.` : "The longest wait comes first.", go: { label: "Start packing", href: boxPage(first.ready, "/staff/orders") } },
    packed > 0 && { key: "packed", sign: "packed", tone: "plain", title: `Ship ${count(packed, "box", "boxes")}`, why: "Packed, waiting for a USPS label.", go: { label: "Start shipping", href: boxPage(first.packed, "/staff/orders?view=packed") } },
    singleRequests > 0 && { key: "single", sign: "waiting", tone: "plain", title: `Answer ${count(singleRequests, "member")} who ${singleRequests === 1 ? "wants" : "want"} order 1 shipped alone`, why: "They don't want to wait for order 2.", go: { label: "Open requests", href: "/staff/orders?view=waiting" } },
    failedEmails > 0 && { key: "emails", sign: "email", tone: "bad", title: `${count(failedEmails, "email")} could not be sent`, why: "The member has not heard from us.", go: { label: "Open emails", href: "/staff/emails?show=failed" } },
    failedFees > 0 && { key: "failed-fees", sign: "card", tone: "bad", title: `${count(failedFees, "fee")} could not be charged`, why: `Try again, or waive ${failedFees === 1 ? "it" : "them"}.`, go: { label: "Open fees", href: "/staff/fees?view=failed" } },
    renewals.length > 0 && {
      key: "renewals", sign: "card", tone: "bad", title: `${count(renewals.length, "plan")} could not be renewed`, why: "The daily job tries again. After the last try the member can pay in My Account.", go: renewals.length === 1 ? { label: "Open member", href: `/staff/members/${renewals[0]!.memberId}` } : null,
      about: renewals.map(({ memberId, member, tries, givenUp }) => ({ href: `/staff/members/${memberId}`, label: `${member}, ${count(tries, "try", "tries")}${givenUp ? ", no more" : ""}` })),
    },
    newLabels.length > 0 && { key: "labels", sign: "label", tone: "warn", title: `Send ${count(newLabels.length, "new return label")}`, why: "No USPS scan by day 28. Make a label, email it to the member and note its number on the box page.", go: oneOrList(newLabels, "overdue"), about: boxLinks(newLabels) },
    comingBack > 0 && { key: "returning", sign: "returning", tone: "plain", title: `Check in ${count(comingBack, "box", "boxes")}`, why: "On the way back. Scan the discs when they arrive.", go: { label: "Check in", href: "/staff/check-in" } },
    arriving > 0 && { key: "arriving", sign: "arriving", tone: "plain", title: `Tick ${count(arriving, "box", "boxes")} that may have arrived`, why: "Look them up at USPS. The return date counts from the day of delivery.", go: { label: "Open list", href: "/staff/orders?view=out" } },
    pendingFees > 0 && { key: "fees", sign: "fee", tone: "plain", title: `Decide ${count(pendingFees, "fee")}`, why: "Nothing is charged until you approve it.", go: { label: "Open fees", href: "/staff/fees" } },
    missing > 0 && { key: "missing", sign: "missing", tone: "warn", title: `Find the discs missing from ${count(missing, "return")}`, why: "The box is here, some discs are not. Look on the shelf and in the packaging first.", go: { label: "See the discs", href: "/staff/check-in#missing" } },
    lost.length > 0 && { key: "lost", sign: "missing", tone: "warn", title: `Look for ${count(lost.length, "return")} that never arrived`, why: "USPS scanned them, but they are not here 60 days after delivery. Decide on the box page.", go: oneOrList(lost, "returning"), about: boxLinks(lost) },
    stuck.length > 0 && { key: "stuck", sign: "waiting", tone: "warn", title: `${count(stuck.length, "first order")} cannot get an order 2`, why: "The plan is paused or has ended. Ask the member, then ship order 1 alone or cancel it on the box page.", go: oneOrList(stuck, "waiting"), about: boxLinks(stuck) },
  ];
  return all.filter((task) => task !== false);
}
