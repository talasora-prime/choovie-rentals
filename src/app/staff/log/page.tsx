import type { Metadata } from "next";
import Link from "next/link";
import { Pager, StaffHead, Table, Tabs } from "@/components/staff/parts";
import "@/components/staff/titles/titles.css";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { EmptyState } from "@/components/ui/Notice";
import { normalizeDiscCode } from "@/lib/rentals/codes";
import { requireStaff } from "@/lib/staff/access";
import { timeText } from "@/lib/staff/format";
import { LOG_AREAS, logPeople, readLog, type LogArea } from "@/lib/staff/log";
import { logSentence } from "@/lib/staff/log-words";
import { one, pageOf, pick, type Search } from "@/lib/staff/paging";

export const metadata: Metadata = { title: "Activity" };

const PATH = "/staff/log";
const TABS: Record<LogArea, string> = { all: "All", boxes: "Boxes", stock: "Titles and stock", fees: "Fees", plans: "Plans", codes: "Discount codes", other: "Other" };

export default async function LogPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireStaff();
  const search = await searchParams;
  const [area, who, box, copy] = [pick(search, "area", LOG_AREAS), one(search, "who"), one(search, "box"), one(search, "copy")];
  const [people, list] = await Promise.all([logPeople(), readLog({ area, who, box: box.replace(/\D/g, ""), copy: copy ? (normalizeDiscCode(copy) ?? copy) : "" }, pageOf(search))]);
  const filtered = Boolean(who || box || copy || area !== "all");
  return (
    <>
      <StaffHead title="Activity">Who did what, newest first. Nothing here can be changed or deleted.</StaffHead>
      <form action={PATH} role="search" aria-label="Activity" className="st-search" key={`${who}|${box}|${copy}`}>
        {area === "all" ? null : <input type="hidden" name="area" value={area} />}
        <SelectField label="Person" name="who" defaultValue={who}>
          <option value="">Everyone</option>
          <option value="jobs">Scheduled jobs</option>
          {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
        </SelectField>
        <TextField label="Box number" name="box" inputMode="numeric" defaultValue={box} autoComplete="off" maxLength={12} />
        <TextField label="Disc code" name="copy" placeholder="CH-" defaultValue={copy} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} />
        <Button type="submit">Show</Button>
        {filtered ? <Link className="st-link" href={PATH}>Clear</Link> : null}
      </form>
      <Tabs path={PATH} search={search} name="area" current={area} tabs={LOG_AREAS.map((value) => ({ value, label: TABS[value] }))} />
      {list.rows.length === 0 ? (
        <EmptyState title="Nothing here">{filtered ? "No activity fits these filters. Check the number or the code." : "Every change staff and jobs make appears here."}</EmptyState>
      ) : (
        <Table cards label="Activity" head={["When", "Who", "What"]}>
          {list.rows.map((row) => (
            <tr key={row.id}>
              <td className="st-dim st-num">{timeText(row.at)}</td>
              <td>{row.who ?? <span className="st-dim">Scheduled job</span>}</td>
              <td>
                <div>{logSentence(row.action, row.data)}</div>
                {row.link ? <Link className="st-link" href={row.link.href} prefetch={false}>{row.link.label}</Link> : row.box ? <span className="st-dim">Box {row.box}</span> : null}
                {row.link && row.member ? ", " : null}
                {row.member ? <Link className="st-link" href={`/staff/members/${row.member.id}`} prefetch={false}>{row.member.name}</Link> : null}
              </td>
            </tr>
          ))}
        </Table>
      )}
      <Pager path={PATH} search={search} list={list} what={["entry", "entries"]} />
    </>
  );
}
