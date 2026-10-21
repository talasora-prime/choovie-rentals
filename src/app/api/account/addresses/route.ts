import { NextResponse } from "next/server";
import { listAddresses, parseAddress, saveAddress } from "@/lib/account/addresses";
import { getSessionMember } from "@/lib/account/member";

export async function GET() {
  const member = await getSessionMember();
  if (!member) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  return NextResponse.json({ addresses: await listAddresses(member.id) });
}

export async function POST(request: Request) {
  const member = await getSessionMember();
  if (!member) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const parsed = parseAddress(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const address = await saveAddress(member.id, parsed.value);
  return NextResponse.json({ address });
}
