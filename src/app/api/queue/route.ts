import { getSessionMember } from "@/lib/account/member";
import { readMemberRequest } from "@/lib/auth/member-request";
import { findDisc, isUuid } from "@/lib/queue/discs";
import { addToQueue, moveInQueue, QUEUE_LIMIT, queuedIds, QueueError, removeFromQueue } from "@/lib/queue/queue";

// The answer is about one member, so nothing on the way may keep it.
const PRIVATE = { "Cache-Control": "private, no-store" };
const answer = (ids: string[], more: object = {}) =>
  Response.json({ signedIn: true, ids, count: ids.length, limit: QUEUE_LIMIT, ...more }, { headers: PRIVATE });

/** Which discs are queued, first disc first. Public pages ask this too, so a visitor gets an empty queue, not an error. */
export async function GET() {
  const member = await getSessionMember();
  if (!member) return Response.json({ signedIn: false, ids: [], count: 0, limit: QUEUE_LIMIT }, { headers: PRIVATE });
  return answer(await queuedIds(member.id));
}

/** Add { discId } or { slug, format }. `place` puts it back where it was, for undo. */
export async function POST(request: Request) {
  return change(request, async (memberId, body) => {
    const discId = isUuid(body.discId) ? body.discId : await findDisc(String(body.slug ?? ""), String(body.format ?? ""));
    if (!discId) throw new QueueError("unknown_disc", "That disc is not in our catalog.");
    const place = Number.isInteger(body.place) ? Number(body.place) : undefined;
    const { ids, added, name } = await addToQueue(memberId, discId, place);
    return answer(ids, { discId, added, name });
  });
}

/** Move { discId } to a zero-based { place }. 0 is the top. */
export async function PATCH(request: Request) {
  return change(request, async (memberId, body) => {
    if (!isUuid(body.discId) || !Number.isInteger(body.place) || Number(body.place) < 0) {
      return Response.json({ error: "Choose a place in the queue.", code: "bad_request" }, { status: 400 });
    }
    return answer(await moveInQueue(memberId, body.discId, Number(body.place)));
  });
}

export async function DELETE(request: Request) {
  return change(request, async (memberId, body) => answer(await removeFromQueue(memberId, isUuid(body.discId) ? body.discId : "")));
}

const STATUS = { unknown_disc: 404, not_in_queue: 404, queue_full: 409 } as const;

async function change(request: Request, work: (memberId: string, body: Record<string, unknown>) => Promise<Response>): Promise<Response> {
  const read = await readMemberRequest(request);
  if (read instanceof Response) return read;
  try {
    return await work(read.member.id, read.body);
  } catch (error) {
    if (error instanceof QueueError) return Response.json({ error: error.message, code: error.code }, { status: STATUS[error.code] });
    throw error;
  }
}
