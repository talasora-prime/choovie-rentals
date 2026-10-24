import { assertServerOwnsPrice } from "@/lib/cart/price";
import { resolveCartMemberId } from "@/lib/cart/member";
import { CartError } from "@/lib/cart/types";
import { addCartLineResult, getCart, getHeaderCartCount, removeCartLine } from "@/lib/cart/service";
import { getRentalStore } from "@/lib/cart/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function unauthenticated() {
  return Response.json({ error: "Sign in to continue.", code: "unauthenticated" }, { status: 401 });
}

async function memberId(): Promise<string | null> {
  return resolveCartMemberId();
}

export async function GET() {
  const id = await memberId();
  if (!id) return unauthenticated();
  const cart = await getCart(id, getRentalStore());
  return Response.json(cart);
}

export async function POST(request: Request) {
  const id = await memberId();
  if (!id) return unauthenticated();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "The cart request could not be read.", code: "bad_request" }, { status: 400 });
  try {
    assertServerOwnsPrice(body);
    const added = await addCartLineResult(
      {
        memberId: id,
        slug: typeof body.slug === "string" ? body.slug : "",
        format: typeof body.format === "string" ? body.format : "",
      },
      getRentalStore(),
    );
    return Response.json({
      line: added.line,
      count: await getHeaderCartCount(id, getRentalStore()),
      alreadyPresent: added.alreadyPresent,
    });
  } catch (error) {
    if (error instanceof CartError) {
      return Response.json({ error: error.message, code: error.code }, { status: 400 });
    }
    throw error;
  }
}

export async function DELETE(request: Request) {
  const id = await memberId();
  if (!id) return unauthenticated();
  const body = (await request.json().catch(() => null)) as { lineId?: unknown; memberId?: unknown; userId?: unknown } | null;
  const lineId = typeof body?.lineId === "string" ? body.lineId : "";
  const removed = await removeCartLine(id, lineId, getRentalStore());
  if (!removed) {
    return Response.json({ error: "That disc is not in your cart.", code: "not_found" }, { status: 404 });
  }
  return Response.json({ ok: true, count: await getHeaderCartCount(id, getRentalStore()) });
}
