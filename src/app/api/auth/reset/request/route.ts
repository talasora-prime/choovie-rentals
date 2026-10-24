import { after, NextResponse } from "next/server";
import { clientIp } from "@/lib/auth/rate-limit";
import { requestPasswordReset, RESET_REQUEST_MESSAGE } from "@/lib/auth/reset";

export async function POST(request: Request) {
  let identifier = "";
  try {
    const body = (await request.json()) as { identifier?: unknown };
    if (typeof body.identifier === "string") identifier = body.identifier;
  } catch {
    identifier = "";
  }
  if (!identifier.trim()) {
    return NextResponse.json({ error: "Enter your username or email." }, { status: 400 });
  }
  const { delivery } = await requestPasswordReset(identifier, { ip: clientIp(request) });
  if (delivery) {
    // Keep the email send alive after the response without delaying it. The work has
    // already started; outside a Next request scope (tests) `after` throws, which is fine.
    try {
      after(delivery);
    } catch {
      // Delivery continues fire-and-forget; errors are recorded on the outbox row.
    }
  }
  return NextResponse.json({ message: RESET_REQUEST_MESSAGE });
}
