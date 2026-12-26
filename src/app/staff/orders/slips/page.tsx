import type { Metadata } from "next";
import Link from "next/link";
import { StaffHead } from "@/components/staff/parts";
import { PrintButton } from "@/components/staff/PrintButton";
import { Slip } from "@/components/staff/Slip";
import { EmptyState } from "@/components/ui/Notice";
import { requireStaff } from "@/lib/staff/access";
import { listBoxes, readBox, type BoxDetail } from "@/lib/staff/boxes";
import { pageOf, type Search } from "@/lib/staff/paging";

export const metadata: Metadata = { title: "Packing slips" };

/** Every box to pack, one slip a page, in the order of the list. */
export default async function SlipsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireStaff();
  const page = pageOf(await searchParams);
  const list = await listBoxes("ready", "", page);
  const slips: BoxDetail[] = [];
  for (const { number } of list.rows) {
    const box = await readBox(number);
    if (box) slips.push(box);
  }
  return (
    <>
      <div className="st-noprint">
        <StaffHead title="Packing slips" action={slips.length ? <PrintButton>{slips.length === 1 ? "Print 1 slip" : `Print ${slips.length} slips`}</PrintButton> : null}>
          One page for each box to pack. Scan the barcode of a slip in &quot;Find a box&quot; to open its box.
        </StaffHead>
        <p><Link className="st-link" href="/staff/orders">Back to orders</Link></p>
        {page < list.pages ? <p><Link className="st-link" href={`/staff/orders/slips?page=${page + 1}`}>Next {Math.min(50, list.total - page * 50)} slips</Link></p> : null}
      </div>
      {slips.length ? slips.map((box) => <Slip key={box.id} box={box} />) : <EmptyState title="No box to pack">Slips appear when both orders of a box are in.</EmptyState>}
    </>
  );
}
