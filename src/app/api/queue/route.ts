import { readMemberPlanStatus } from "@/lib/account/plan-status";
import { db } from "@/db";
import { LOGIN_REDIRECT, SUBSCRIBE_REDIRECT, decideQueueAccess } from "@/lib/queue/access";
import { limitsForPlan, type QueueLimits } from "@/lib/queue/limits";
import { resolveQueueMemberId } from "@/lib/queue/member";
import { QueueError } from "@/lib/queue/order";
import { addDisc, isUuid, listQueue, moveDiscTo, moveDiscToTop, removeDisc, resolveCatalogDisc, setQueueOrder, type QueueEntry } from "@/lib/queue/queue";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type QueueBody = {
  items: QueueEntry[];
  limits: QueueLimits;
};

async function gate(): Promise<{ memberId: string; limits: QueueLimits } | Response> {
  const memberId = await resolveQueueMemberId();
  if (!memberId) {
    return Response.json(
      { error: "Sign in to open your movie queue.", code: "unauthenticated", redirectTo: LOGIN_REDIRECT },
      { status: 401 },
    );
  }
  const status = await readMemberPlanStatus(memberId);
  const access = decideQueueAccess(memberId, status.subscription?.status ?? null, status.subscription?.plan ?? null);
  if (access.decision !== "ok") {
    return Response.json(
      { error: "An active subscription is required.", code: "subscription_required", redirectTo: SUBSCRIBE_REDIRECT },
      { status: 403 },
    );
  }
  return { memberId, limits: limitsForPlan(access.plan) };
}

async function payload(memberId: string, limits: QueueLimits): Promise<QueueBody> {
  return { items: await listQueue(db(), memberId), limits };
}

function failure(error: unknown, memberId: string, limits: QueueLimits): Promise<Response> | Response {
  if (!(error instanceof QueueError)) throw error;
  if (error.code === "limit") {
    return payload(memberId, limits).then((body) => Response.json({ ...body, error: "Queue limit reached", code: "limit_reached" }, { status: 409 }));
  }
  if (error.code === "unknown_disc") return Response.json({ error: error.message, code: "unknown_disc" }, { status: 404 });
  if (error.code === "not_found") return Response.json({ error: error.message, code: "not_found" }, { status: 404 });
  return Response.json({ error: error.message, code: error.code }, { status: 400 });
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const body = (await request.json().catch(() => null)) as unknown;
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  return body as Record<string, unknown>;
}

export async function GET() {
  const opened = await gate();
  if (opened instanceof Response) return opened;
  return Response.json(await payload(opened.memberId, opened.limits));
}

export async function POST(request: Request) {
  const opened = await gate();
  if (opened instanceof Response) return opened;
  const body = await readBody(request);
  if (!body) return Response.json({ error: "The queue request could not be read.", code: "bad_request" }, { status: 400 });
  try {
    const discId = await discFromBody(body);
    if (!discId) return Response.json({ error: "That title is not in the catalog.", code: "unknown_disc" }, { status: 404 });
    const items = await addDisc(db(), opened.memberId, discId, { maxTitles: opened.limits.maxTitles });
    return Response.json({ items, limits: opened.limits });
  } catch (error) {
    return failure(error, opened.memberId, opened.limits);
  }
}

async function discFromBody(body: Record<string, unknown>): Promise<string | null> {
  if (typeof body.discId === "string") {
    if (!isUuid(body.discId)) return null;
    return body.discId;
  }
  if (typeof body.slug === "string" && typeof body.format === "string") return resolveCatalogDisc(db(), body.slug, body.format);
  return null;
}

export async function DELETE(request: Request) {
  const opened = await gate();
  if (opened instanceof Response) return opened;
  const body = await readBody(request);
  const discId = typeof body?.discId === "string" ? body.discId : "";
  if (!isUuid(discId)) return Response.json({ error: "That title is not in your queue.", code: "not_found" }, { status: 404 });
  try {
    const items = await removeDisc(db(), opened.memberId, discId);
    return Response.json({ items, limits: opened.limits });
  } catch (error) {
    return failure(error, opened.memberId, opened.limits);
  }
}

export async function PATCH(request: Request) {
  const opened = await gate();
  if (opened instanceof Response) return opened;
  const body = await readBody(request);
  if (!body) return Response.json({ error: "The queue request could not be read.", code: "bad_request" }, { status: 400 });
  try {
    const action = body.action;
    const discId = typeof body.discId === "string" ? body.discId : "";
    let items;
    if (action === "top") items = await moveDiscToTop(db(), opened.memberId, discId);
    else if (action === "move") items = await moveDiscTo(db(), opened.memberId, discId, Number(body.toIndex));
    else if (action === "order" && Array.isArray(body.order) && body.order.every((id) => typeof id === "string")) {
      items = await setQueueOrder(db(), opened.memberId, body.order);
    } else return Response.json({ error: "That queue change is not supported.", code: "bad_request" }, { status: 400 });
    return Response.json({ items, limits: opened.limits });
  } catch (error) {
    return failure(error, opened.memberId, opened.limits);
  }
}
