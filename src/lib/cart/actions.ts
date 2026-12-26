"use server";
// What the queue and cart pages ask for. Next.js checks that these requests come from our own pages.
import { getSessionMember } from "@/lib/account/member";
import { isUuid } from "@/lib/queue/discs";
import { addToCart, CartError, fillFromQueue, moveBackToQueue, startOrder } from "./service";

export type CartAnswer = { ok: true } | { ok: false; error: string };

async function asMember(work: (memberId: string) => Promise<unknown>): Promise<CartAnswer> {
  const member = await getSessionMember();
  if (!member) return { ok: false, error: "Log in to use your Movie Queue." };
  try {
    await work(member.id);
    return { ok: true };
  } catch (error) {
    if (error instanceof CartError) return { ok: false, error: error.message };
    throw error;
  }
}

/** The discs of one order go from the queue page to checkout. */
export async function startOrderAction(discIds: string[]): Promise<CartAnswer> {
  const ids = Array.isArray(discIds) ? [...new Set(discIds.filter(isUuid))].slice(0, 20) : [];
  return asMember((memberId) => startOrder(memberId, ids));
}

export async function fillOrderAction(): Promise<CartAnswer> {
  return asMember(fillFromQueue);
}

export async function moveBackAction(discId: string): Promise<CartAnswer> {
  return asMember((memberId) => moveBackToQueue(memberId, discId));
}

/** Undo for moveBackAction. */
export async function putBackAction(discId: string): Promise<CartAnswer> {
  return asMember((memberId) => addToCart(memberId, discId));
}
