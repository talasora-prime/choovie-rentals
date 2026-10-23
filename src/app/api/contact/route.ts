import { NextResponse } from "next/server";
import { deliverContact, validateContact } from "@/lib/contact-mail";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = null;
  }

  const parsed = validateContact(body);
  if (!parsed.ok) {
    return NextResponse.json({ ok: false, error: "invalid", errors: parsed.errors }, { status: 400 });
  }

  const result = await deliverContact(parsed.value);
  if (result.status === "sent") return NextResponse.json({ ok: true });

  const status = result.status === "unavailable" ? 503 : 502;
  return NextResponse.json({ ok: false, error: result.status, message: result.message }, { status });
}
