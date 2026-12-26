import { NextResponse } from "next/server";
import { HONEYPOT, contactMessages, validateContact, type ContactErrors, type ContactResult } from "@/lib/contact-fields";
import { allowContact } from "@/lib/contact-limit";
import { siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

const MAX_BYTES = 32_000;
const STATUS: Record<ContactResult, number> = { preview: 200, invalid: 400, limited: 429, failed: 400 };

/** Browsers always name the page a POST came from. Another site may not post here. */
function fromThisSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  if (!URL.canParse(origin)) return false;
  const { host } = new URL(origin);
  return host === request.headers.get("host") || host === new URL(siteUrl()).host;
}

async function readBody(request: Request, isForm: boolean): Promise<unknown> {
  const body = await request.text();
  if (body.length > MAX_BYTES) return null;
  if (isForm) return Object.fromEntries(new URLSearchParams(body));
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

/**
 * Checks a question and then drops it. Nothing is stored, logged or sent: this site is a preview, and it must never write
 * to a @choovierentals.com address. The answer always says so.
 */
export async function POST(request: Request) {
  const isForm = (request.headers.get("content-type") ?? "").includes("application/x-www-form-urlencoded");
  const answer = (result: ContactResult, errors?: ContactErrors) => {
    // Without JavaScript the browser follows this back to the form.
    if (isForm) return new NextResponse(null, { status: 303, headers: { Location: `/faq?contact=${result}#contact` } });
    const message = result === "invalid" ? undefined : contactMessages[result];
    return NextResponse.json({ result, message, errors }, { status: STATUS[result] });
  };

  if (!fromThisSite(request)) return NextResponse.json({ result: "failed", message: contactMessages.failed }, { status: 403 });
  const body = await readBody(request, isForm);
  // A filled trap field gets the normal answer, so a bot learns nothing.
  if (body && typeof body === "object" && (body as Record<string, unknown>)[HONEYPOT]) return answer("preview");
  const parsed = validateContact(body);
  if (!parsed.ok) return answer("invalid", parsed.errors);
  if (!allowContact(parsed.value.email, request)) return answer("limited");
  return answer("preview");
}
