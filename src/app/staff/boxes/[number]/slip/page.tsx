import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/staff/PrintButton";
import { Slip } from "@/components/staff/Slip";
import { StaffHead } from "@/components/staff/parts";
import { requireStaff } from "@/lib/staff/access";
import { readBox } from "@/lib/staff/boxes";

export const metadata: Metadata = { title: "Packing slip" };

export default async function SlipPage({ params }: { params: Promise<{ number: string }> }) {
  await requireStaff();
  const box = await readBox(Number((await params).number));
  if (!box) notFound();
  return (
    <>
      <div className="st-noprint">
        <StaffHead title={`Slip for box ${box.number}`} trail={[{ href: "/staff/orders", label: "Orders" }, { href: `/staff/boxes/${box.number}`, label: `Box ${box.number}` }]} action={<PrintButton>Print slip</PrintButton>} />
      </div>
      <Slip box={box} />
    </>
  );
}
