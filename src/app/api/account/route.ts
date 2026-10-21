import { NextResponse } from "next/server";
import { loadAccountDashboard } from "@/lib/account/dashboard";
import { getSessionMember } from "@/lib/account/member";

export async function GET() {
  const member = await getSessionMember();
  if (!member) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  const dashboard = await loadAccountDashboard(member);
  return NextResponse.json({
    member: { id: member.id, email: member.email, username: member.username, name: member.name },
    orders: dashboard.orders,
    planStatus: dashboard.planStatus,
    addresses: dashboard.addresses,
    paymentMethods: dashboard.paymentMethods,
  });
}
