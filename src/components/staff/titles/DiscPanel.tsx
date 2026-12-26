import Link from "next/link";
import { addCopiesAction, confirmDiscAction, moveCopyAction, undoAddCopiesAction, undoCopyAction, updateDiscAction } from "@/app/staff/_actions/stock";
import { Choice, TextField } from "@/components/ui/Field";
import { FormatMark } from "@/components/ui/FormatMark";
import { FORMAT_LABEL } from "@/lib/catalog/types";
import { FORMAT_SLUG } from "@/lib/catalog/url";
import { dollars } from "@/lib/plans";
import { COPY_STATUSES, type CopyStatus } from "@/lib/rentals/types";
import { dayText } from "@/lib/staff/format";
import { COPY_MOVES, discStamp, MOST_NEW_COPIES, type CopyRow, type DiscDetail } from "@/lib/staff/stock";
import { Status, Table } from "../parts";
import { AddCopies } from "./AddCopies";
import { DialogAction } from "./StaffAction";
import { COPY_TONE } from "./Stock";

/** What a change means for the shop, next to every choice. */
const MEANS: Partial<Record<CopyStatus, string>> = {
  available: "Goes back on the shelf. Members can order it at once.",
  damaged: "Off the shelf. Nobody gets it until you set it back to available.",
  lost: "Off the shelf and not counted any more. If you find it, set it back to available.",
  retired: "Out of use for good, for example worn out or sold off. The code stays in the history.",
};

/** One format of a title: its numbers, its copies and everything staff can do with them. `found` is a scanned code. */
export function DiscPanel({ disc, slug, found }: { disc: DiscDetail; slug: string; found: string | null }) {
  const label = FORMAT_LABEL[disc.format];
  const starter = disc.previewData || disc.copies.some((copy) => copy.previewData);
  const cost = dollars(disc.replacementCents);
  const count = (status: CopyStatus) => disc.copies.filter((copy) => copy.status === status).length;
  return (
    <section className="st-panel cat-disc" aria-labelledby={`disc-${disc.id}`}>
      <div className="cat-disc-head">
        <FormatMark format={disc.format} />
        <h2 id={`disc-${disc.id}`}>{label}</h2>
        {starter ? <Status tone="warn">Preview data</Status> : null}
        <span className="st-dim">{[disc.features.join(", "), `replacement cost ${cost}`].filter(Boolean).join(", ")}</span>
      </div>
      <dl className="cat-counts">
        {COPY_STATUSES.filter((status) => status !== "retired" || count(status) > 0).map((status) => (
          <div key={status} data-zero={count(status) === 0}><dt>{status}</dt><dd>{count(status)}</dd></div>
        ))}
      </dl>
      {disc.copies.length ? (
        <Table label={`Copies on ${label}`} head={["Code", "State", { text: "Reason", className: "st-wide" }, { text: "Changed", className: "st-wide" }, { text: "Action", className: "st-right" }]}>
          {disc.copies.map((copy) => (
            <tr key={copy.id} id={copy.code} className={copy.code === found ? "cat-found" : undefined}>
              <td><Link className="st-link st-code" href={`/staff/log?copy=${copy.code}`} prefetch={false} title="What happened to this copy">{copy.code}</Link></td>
              <td>
                <Status tone={COPY_TONE[copy.status]}>{copy.status}</Status>{" "}
                {copy.box ? <Link className="st-link" href={`/staff/boxes/${copy.box}`} prefetch={false}>box {copy.box}</Link> : null}
              </td>
              <td className="st-wide st-dim">{copy.note}</td>
              <td className="st-wide st-dim">{dayText(copy.updatedAt)}</td>
              <td className="st-right">{COPY_MOVES[copy.status].length ? <ChangeCopy copy={copy} /> : null}</td>
            </tr>
          ))}
        </Table>
      ) : (
        <p className="st-dim">No copies yet. Members see &quot;Out of stock&quot;.</p>
      )}
      <div className="cat-foot">
        <AddCopies action={addCopiesAction} undoAction={undoAddCopiesAction} most={MOST_NEW_COPIES} discId={disc.id} slug={slug} />
        <div className="st-row">
          {disc.copies.length ? <Link className="st-link" href={`/staff/titles/${slug}/labels?format=${FORMAT_SLUG[disc.format]}`} prefetch={false}>Print labels</Link> : null}
          <DialogAction action={updateDiscAction} values={{ discId: disc.id, seen: discStamp(disc) }} button="Edit cost and features" name={`of ${label}`} title={`${label}: cost and features`} submit="Save">
            <TextField label="Replacement cost" hint="Charged when a disc does not come back by day 60, or comes back with new damage." name="cost" inputMode="decimal" defaultValue={cost} required />
            <TextField label="Sound and picture" hint="Such as Dolby Atmos, HDR10, Dolby Vision. Put a comma between them." name="features" defaultValue={disc.features.join(", ")} />
          </DialogAction>
          {starter ? (
            <DialogAction action={confirmDiscAction} values={{ discId: disc.id }} button="Confirm as real" name={label} title={`Is ${label} right?`} submit="Yes, this is real">
              <p>The preview data mark goes away. Confirm it only after you checked all of this against the shelf. This has no undo, but you can still edit everything.</p>
              <ul className="list-disc pl-5">
                <li>Choovie has this title on {label}.</li>
                <li>Sound and picture: {disc.features.join(", ") || "nothing entered"}.</li>
                <li>Replacement cost: {cost}.</li>
                <li>{disc.copies.length === 1 ? "1 copy has" : `${disc.copies.length} copies have`} the code and state shown here.</li>
              </ul>
            </DialogAction>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function ChangeCopy({ copy }: { copy: CopyRow }) {
  const moves = COPY_MOVES[copy.status];
  return (
    <DialogAction action={moveCopyAction} undoAction={undoCopyAction} values={{ copyId: copy.id, from: copy.status }} button="Change" name={copy.code} title={`${copy.code} is ${copy.status}`} submit="Save">
      {copy.status === "reserved" ? <p>It is promised to {copy.box ? `box ${copy.box}` : "a box"}. After this change, scan another copy when you pack that box.</p> : null}
      <fieldset className="cat-reasons">
        <legend>Set it to</legend>
        {moves.map((to) => (
          <Choice key={to} type="radio" name="to" value={to} required defaultChecked={moves.length === 1} label={<><b>{to}</b><small>{MEANS[to]}</small></>} />
        ))}
      </fieldset>
      <TextField label="Reason" hint="A few words for whoever looks at this copy next." name="note" maxLength={300} required autoComplete="off" />
    </DialogAction>
  );
}
