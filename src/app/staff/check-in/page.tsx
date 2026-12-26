import type { Metadata } from "next";
import Link from "next/link";
import { ScanForm } from "@/components/staff/ScanForm";
import { MissingDiscs } from "@/components/staff/MissingDiscs";
import { StaffHead, Table } from "@/components/staff/parts";
import { requireStaff } from "@/lib/staff/access";
import { boxesWithMissingDiscs, listBoxes } from "@/lib/staff/boxes";
import { dayText } from "@/lib/staff/format";
import { checkInAction } from "../_actions/boxes";

export const metadata: Metadata = { title: "Check in" };

export default async function CheckInPage() {
  await requireStaff();
  const [{ rows, total }, missing] = await Promise.all([listBoxes("returning", "", 1), boxesWithMissingDiscs()]);
  return (
    <>
      <StaffHead title="Check in">Open a returned box, look at each disc and scan its code. No need to open the box page first.</StaffHead>
      <ScanForm scan={checkInAction} conditions={[{ value: "ok", label: "Good" }, { value: "damaged", label: "Damaged" }]} />
      {missing.length ? (
        <>
          <h2 className="st-h2" id="missing">Not complete yet</h2>
          <p className="st-dim">Some discs of these boxes are checked in. These are still out.</p>
          <MissingDiscs rows={missing} />
        </>
      ) : null}
      {rows.length ? (
        <>
          <h2 className="st-h2">On the way back: {total}</h2>
          <Table label="Boxes on the way back" head={["Box", "Member", { text: "Still out", className: "st-right" }, "USPS scan"]}>
            {rows.map((row) => (
              <tr key={row.id}>
                <td><Link className="st-link st-num" href={`/staff/boxes/${row.number}`} prefetch={false}>{row.number}</Link></td>
                <td>{row.member}</td>
                <td className="st-right st-num">{row.discs - row.settled} of {row.discs}</td>
                <td>{row.returnScannedAt ? dayText(row.returnScannedAt) : ""}</td>
              </tr>
            ))}
          </Table>
        </>
      ) : null}
    </>
  );
}
