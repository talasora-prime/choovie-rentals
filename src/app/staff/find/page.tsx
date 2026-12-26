import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FindField } from "@/components/staff/FindField";
import { StaffHead } from "@/components/staff/parts";
import { requireStaff } from "@/lib/staff/access";
import { findBox } from "@/lib/staff/boxes";
import { one, type Search } from "@/lib/staff/paging";

export const metadata: Metadata = { title: "Find a box" };

export default async function FindPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireStaff();
  const typed = one(await searchParams, "code");
  const found = typed ? await findBox(typed) : null;
  if (found && "number" in found) redirect(`/staff/boxes/${found.number}`);
  const q = encodeURIComponent(typed);
  return (
    <>
      <StaffHead title={found ? `${found.code} is in no box` : typed ? `No box for "${typed}"` : "Find a box"}>
        {found ? "This copy is not packed, promised or out right now." : "Scan a disc code or a tracking number, or type a box number."}
      </StaffHead>
      <FindField id="staff-find-again" large />
      {typed ? (
        <ul className="st-row mt-4">
          <li><Link className="st-link" href={`/staff/titles?q=${q}`}>Look in titles and stock</Link></li>
          <li><Link className="st-link" href={`/staff/members?q=${q}`}>Look in members</Link></li>
        </ul>
      ) : null}
    </>
  );
}
