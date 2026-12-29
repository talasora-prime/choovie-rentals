// Turns an audit row into a sentence. An action without its own sentence still shows its name and facts, so nothing is hidden.
import { FORMAT_LABEL, isDiscFormat } from "@/lib/catalog/types";
import { dollars } from "@/lib/plans";
import { dayText } from "./format";

type Data = Record<string, unknown>;
const word = (value: unknown): string => (typeof value === "string" || typeof value === "number" ? String(value) : "");
const money = (value: unknown) => (typeof value === "number" ? dollars(value) : "an amount");
const format = (value: unknown) => (isDiscFormat(value) ? FORMAT_LABEL[value] : word(value));
const day = (value: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(word(value)) ? dayText(word(value)) : word(value));
const why = (value: unknown) => (word(value) ? `: "${word(value)}"` : "");
const copies = (data: Data) => (data.count === 1 ? "1 copy" : `${word(data.count)} copies`);
const codes = (data: Data) => (Array.isArray(data.codes) ? ` (${data.codes.slice(0, 5).map(word).join(", ")}${data.codes.length > 5 ? " and more" : ""})` : "");

const FACT_NAMES: Record<string, string> = {
  name: "name", sortName: "", year: "year", rating: "rating", runtimeMinutes: "runtime", director: "director", cast: "cast", genres: "genres", label: "label", synopsis: "synopsis", trailerUrl: "trailer", releaseDate: "release date", comingSoon: "coming soon", posterKey: "poster", posterColor: "",
};
const FEE_NAMES: Record<string, string> = { label: "label fee", replacement: "replacement cost", damage: "damage charge" };
const CONDITIONS: Record<string, string> = { ok: "in good order", damaged: "damaged", damaged_reported: "damaged, reported before by the member", lost: "lost" };

const WORDS: Record<string, (data: Data) => string> = {
  "title.edited": (d) => `Edited the facts: ${(Array.isArray(d.changed) ? d.changed : []).map((key) => FACT_NAMES[word(key)] ?? word(key)).filter(Boolean).join(", ")}`,
  "title.added": (d) => `Added the title${d.format ? ` in ${format(d.format)}` : ""}${d.count ? ` with ${copies(d)}` : ""}`,
  "title.hidden": () => "Hid the title from the shop",
  "title.shown": () => "Put the title back in the shop",
  "disc.added": (d) => `Added ${format(d.format)}`,
  "disc.edited": (d) => `Changed ${format(d.format)}: replacement cost ${d.costFrom === d.costTo ? `stays ${money(d.costTo)}` : `${money(d.costFrom)} to ${money(d.costTo)}`}`,
  "disc.confirmed": (d) => `Confirmed ${format(d.format)} as real`,
  "copies.added": (d) => `Added ${copies(d)}${codes(d)}`,
  "copies.removed": (d) => `Took back ${copies(d)} added by mistake${codes(d)}`,
  "copy.changed": (d) => `${word(d.code)}: ${word(d.from)} to ${word(d.to)}${why(d.note)}`,
  "copy.undone": (d) => `${word(d.code)}: undone, ${word(d.to)} again`,
  "payment.noted": (d) => `Note on ${word(d.payment)}, ${money(d.amountCents)}${why(d.note)}`,
  "payment.refunded": (d) => `Sent back ${money(d.amountCents)}${word(d.payment) ? ` of ${word(d.payment)}` : ""}${why(d.note ?? d.why)}`,
  "payment.refund_seen": (d) => `Took over a refund of ${money(d.amountCents)} made in Stripe, ${word(d.payment)}`,
  "code.created": (d) => `Made discount code ${word(d.code)}, ${word(d.percentOff)}% off`,
  "code.edited": (d) => `Changed the limits of ${word(d.code)}`,
  "code.on": (d) => `Switched ${word(d.code)} on`,
  "code.off": (d) => `Switched ${word(d.code)} off`,
  "email.sent_again": () => "Put a failed email back in line",
  "members.imported": (d) => `Brought ${word(d.count)} members over from the old shop`,
  "job.started": () => "Ran the daily job by hand",
  "staff.removed": (d) => `Took away the role ${word(d.was)}`,
  "staff.link_made": () => "Made a link to choose a new password",
  "staff.two_step_on": () => "Switched two-step login on",
  "staff.two_step_off": () => "Switched two-step login off",
  "staff.two_step_reset": () => "Reset two-step login for a lost phone",
  "staff.made": (d) => `Gave the account the role ${word(d.role)}`,
  "plan.ended": () => "Plan ended",
  "plan.renewed": (d) => `Plan renewed for ${money(d.amountCents)}`,
  "plan.renewal_failed": (d) => `Renewal payment failed${why(d.error)}`,
  "fee.notified": (d) => `Emailed the notice for a ${FEE_NAMES[word(d.kind)] ?? "fee"} of ${money(d.amountCents)}`,
  "fee.proposed": (d) => `Put a ${FEE_NAMES[word(d.kind)] ?? "fee"} of ${money(d.amountCents)} on the Fees page to decide`,
  "fee.approved": (d) => `Approved a charge of ${money(d.amountCents)}`,
  "fee.waived": (d) => `Waived a fee${why(d.why)}`,
  "fee.charged": (d) => `Charged the ${FEE_NAMES[word(d.kind)] ?? "fee"} of ${money(d.amountCents)}`,
  "fee.failed": (d) => `A charge of ${money(d.amountCents)} failed${why(d.error)}`,
  "box.reminded": (d) => `Sent the return reminder${d.missing ? " for the missing discs" : ""}, return date ${day(d.dueDay)}`,
  "box.overdue": (d) => `Return date ${day(d.dueDay)} passed${d.missing ? " for the missing discs" : ""}, shipping paused`,
  "box.single_accepted": (d) => `Agreed to ship one order alone${why(d.note)}`,
  "box.single_declined": (d) => `Said no to shipping one order alone${why(d.note)}`,
  "box.copy_missing": (d) => `Marked ${word(d.code)} as lost${d.instead ? `, ${word(d.instead)} goes in instead` : ", no other copy on the shelf"}`,
  "box.disc_left_out": (d) => `Left out ${word(d.disc)}${why(d.note)}, back at the top of the queue`,
  "box.disc_packed": (d) => `Packed ${word(d.code)}${d.insteadOf ? ` instead of ${word(d.insteadOf)}` : ""}${d.replacement ? ", a free replacement" : ""}`,
  "box.packed": () => "Box packed",
  "box.unpacked": () => "Opened the packed box again",
  "box.shipped": (d) => `Shipped with ${word(d.tracking)}${d.pauseOverruled ? `, although shipping was paused${why(d.pauseOverruled)}` : ""}`,
  "box.tracking_corrected": (d) => `Corrected the tracking number: ${word(d.from)} to ${word(d.to)}`,
  "box.delivered": (d) => `Delivered on ${day(d.day)}`,
  "box.return_scanned": (d) => `USPS scanned the return on ${day(d.day)}`,
  "box.new_label": () => "Sent a new return label",
  "box.single_requested": () => "Asked to ship one order alone",
  "box.order_cancelled": (d) => `Cancelled order ${word(d.order)}${why(d.note)}, back on the shelf${codes(d)}`,
  "box.cancelled": (d) => `Cancelled the box${why(d.note)}, back on the shelf${codes(d)}`,
  "box.closed": (d) => `Box closed${why(d.why)}`,
  "disc.checked_in": (d) => `Checked in ${word(d.code)}, ${CONDITIONS[word(d.condition)] ?? word(d.condition)}`,
  "disc.issue_reported": (d) => `Noted a damage report for ${word(d.code)}`,
};

export function logSentence(action: string, data: Data): string {
  const known = WORDS[action];
  if (known) return known(data);
  const facts = Object.entries(data).flatMap(([key, value]) => (word(value) ? [`${key} ${word(value)}`] : []));
  return [action.replace(/[._]/g, " "), ...facts].join(", ");
}
