import { getSessionMember } from "@/lib/account/member";
import { readMemberRequest } from "@/lib/auth/member-request";
import { addToCart, CartError, getHeaderCartCount, moveBackToQueue } from "@/lib/cart/service";
import { findDisc, isUuid } from "@/lib/queue/discs";

export const dynamic = "force-dynamic";

/** How many discs are in the order being built. */
export async function GET() {
  const member = await getSessionMember();
  return Response.json({ count: member ? await getHeaderCartCount(member.id) : 0 }, { headers: { "Cache-Control": "private, no-store" } });
}

/** Add one disc: `{ discId }`, or `{ slug, format }`. */
export async function POST(request: Request) {
  return change(request, async (memberId, discId) => {
    const { added, count } = await addToCart(memberId, discId);
    return { added, count };
  });
}

/** Move one disc back to the queue. */
export async function DELETE(request: Request) {
  return change(request, async (memberId, discId) => {
    await moveBackToQueue(memberId, discId);
    return { count: await getHeaderCartCount(memberId) };
  });
}

async function change(request: Request, work: (memberId: string, discId: string) => Promise<object>): Promise<Response> {
  const read = await readMemberRequest(request);
  if (read instanceof Response) return read;
  const { discId, slug, format } = read.body;
  try {
    const id = isUuid(discId) ? discId : await findDisc(String(slug ?? ""), String(format ?? ""));
    if (!id) throw new CartError("unknown_disc", "That disc is not in our catalog.");
    return Response.json(await work(read.member.id, id));
  } catch (error) {
    if (error instanceof CartError) return Response.json({ error: error.message, code: error.code }, { status: error.code === "unknown_disc" ? 404 : 409 });
    throw error;
  }
}
