import { NextResponse } from "next/server";
import { getSessionMember } from "@/lib/account/member";
import { readMemberPlanStatus } from "@/lib/account/plan-status";

/** Cart reads the signed-in member's plan. The member id comes from the session. */
export async function GET() {
  const member = await getSessionMember();
  if (!member) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  return NextResponse.json(await readMemberPlanStatus(member.id));
}
