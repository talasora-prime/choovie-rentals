import { NextResponse } from "next/server";
import { getSessionMember } from "@/lib/account/member";
import { listMemberOrders } from "@/lib/account/orders";

export async function GET() {
  const member = await getSessionMember();
  if (!member) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  return NextResponse.json({ orders: await listMemberOrders(member.id) });
}
