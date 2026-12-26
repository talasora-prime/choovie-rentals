import { getSessionMember, type SessionMember } from "@/lib/account/member";
import { fromOurSite } from "./origin";

type Body = Record<string, unknown>;

/** The first line of every member route: our own page, a signed-in member, a JSON body. Otherwise the answer to send back. */
export async function readMemberRequest(request: Request): Promise<{ member: SessionMember; body: Body } | Response> {
  if (!fromOurSite(request)) return Response.json({ error: "This request did not come from our site.", code: "wrong_origin" }, { status: 403 });
  const member = await getSessionMember();
  if (!member) return Response.json({ error: "Log in to continue.", code: "signed_out" }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "We couldn't read that request.", code: "bad_request" }, { status: 400 });
  return { member, body: body as Body };
}
