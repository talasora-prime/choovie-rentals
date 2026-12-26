import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { getSessionMember } from "@/lib/account/member";
import { fromOurSite } from "@/lib/auth/origin";
import { clientKey } from "@/lib/client-ip";
import { HONEYPOT, contactMessages, validateContact, type ContactErrors, type ContactFields, type ContactResult } from "@/lib/contact-fields";
import { queueEmail } from "@/lib/outbox";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Not a real mailbox: ".invalid" can never be delivered. Staff read the questions at /staff/emails. */
const STAFF_INBOX = "staff@choovie.invalid";
const MAX_CHARACTERS = 32_000;
const STATUS: Record<ContactResult, number> = { saved: 200, invalid: 400, limited: 429, failed: 500 };

async function readBody(request: Request, isForm: boolean): Promise<unknown> {
  const body = await request.text();
  if (body.length > MAX_CHARACTERS) return null;
  if (isForm) return Object.fromEntries(new URLSearchParams(body));
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

/** Per visitor 10 questions in 10 minutes and 30 in an hour, per email address 3 in 10 minutes. */
async function mayAsk(request: Request, email: string): Promise<boolean> {
  const visitor = clientKey(request);
  const limits = [
    { key: `contact:${visitor}`, limit: 10, windowSeconds: 600 },
    { key: `contact-hour:${visitor}`, limit: 30, windowSeconds: 3600 },
    { key: `contact-email:${email.toLowerCase()}`, limit: 3, windowSeconds: 600 },
  ];
  for (const limit of limits) if (!(await rateLimit(limit)).allowed) return false;
  return true;
}

async function save(question: ContactFields): Promise<void> {
  const member = await getSessionMember();
  await queueEmail(db(), { kind: "contact_copy", to: STAFF_INBOX, memberId: member?.id ?? null, dedupeKey: `contact:${randomUUID()}`, data: question });
}

/** Keeps a question for staff to read. Nothing leaves the server, and the visitor is told so. */
export async function POST(request: Request) {
  const isForm = (request.headers.get("content-type") ?? "").includes("application/x-www-form-urlencoded");
  const answer = (result: ContactResult, errors?: ContactErrors) => {
    // Without JavaScript the browser follows this back to the form.
    if (isForm) return new NextResponse(null, { status: 303, headers: { Location: `/faq?contact=${result}#contact` } });
    return NextResponse.json({ result, message: contactMessages[result], errors }, { status: STATUS[result] });
  };

  if (!fromOurSite(request)) return NextResponse.json({ result: "failed", message: contactMessages.failed }, { status: 403 });
  const body = await readBody(request, isForm);
  // A filled trap field gets the normal answer, so a bot learns nothing.
  if (body && typeof body === "object" && (body as Record<string, unknown>)[HONEYPOT]) return answer("saved");
  const parsed = validateContact(body);
  if (!parsed.ok) return answer("invalid", parsed.errors);
  try {
    if (!(await mayAsk(request, parsed.value.email))) return answer("limited");
    await save(parsed.value);
    return answer("saved");
  } catch {
    // Without the error itself: a database error can repeat the question and the address.
    console.error("A contact question was not saved.");
    return answer("failed");
  }
}
