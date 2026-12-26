// Boxes that came back without all of their discs, with the names and codes to look for.
import Link from "next/link";
import { FORMAT_LABEL } from "@/lib/catalog/types";
import type { MissingRow } from "@/lib/staff/boxes";
import { BoxStatus } from "./labels";
import { Table } from "./parts";

export function MissingDiscs({ rows }: { rows: MissingRow[] }) {
  return (
    <Table cards label="Boxes with missing discs" head={["Box", "Member", "Still out", "State"]}>
      {rows.map((row) => (
        <tr key={row.id}>
          <td><Link className="st-link st-num" href={`/staff/boxes/${row.number}`} prefetch={false}><span className="st-cards-only">Box&nbsp;</span>{row.number}</Link></td>
          <td>{row.member}</td>
          <td>
            <ul>{row.discs.slice(0, SHOWN).map((disc) => <li key={disc.id}>{disc.name} <span className="st-dim">{FORMAT_LABEL[disc.format]}</span> <span className="st-code">{disc.code ?? "No copy"}</span></li>)}</ul>
            {row.discs.length > SHOWN ? <span className="st-dim">and {row.discs.length - SHOWN} more</span> : null}
          </td>
          <td><BoxStatus status="returning" returns={row.returns} /></td>
        </tr>
      ))}
    </Table>
  );
}

const SHOWN = 4;
