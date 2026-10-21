import { NextResponse } from "next/server";
import { getSessionMember } from "@/lib/account/member";
import { stripeBilling } from "@/lib/account/stripe-billing";
import { cancelMemberPlan, changeMemberPlan, pauseMemberPlan } from "@/lib/account/subscription";

export async function POST(request: Request) {
  const member = await getSessionMember();
  if (!member) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const action = body && typeof body === "object" && "action" in body ? (body as { action?: unknown }).action : null;
  const billing = stripeBilling();
  const result =
    action === "change"
      ? await changeMemberPlan(member.id, body, billing)
      : action === "pause"
        ? await pauseMemberPlan(member.id, body, billing)
        : action === "cancel"
          ? await cancelMemberPlan(member.id, body, billing)
          : { ok: false as const, error: "Choose change, pause, or cancel." };
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ message: result.message });
}
