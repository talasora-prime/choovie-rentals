import { randomUUID } from "node:crypto";
import { findTitle } from "@/lib/catalog";
import { getRentalStore, type RentalStore } from "./store";
import { CartError, isCanonicalFormat, type CartLine, type CartSnapshot } from "./types";

export type AddCartLineInput = {
  memberId: string;
  slug: string;
  format: string;
};

function storeOf(store?: RentalStore): RentalStore {
  return store ?? getRentalStore();
}

function assertMemberId(memberId: string): void {
  if (typeof memberId !== "string" || memberId.trim() === "") {
    throw new CartError("member_required", "A member id is required.");
  }
}

/** Adds one line, or returns the existing line for the same title and format. The price is always server-owned zero. */
export async function addCartLine(input: AddCartLineInput, store?: RentalStore): Promise<CartLine> {
  assertMemberId(input.memberId);
  if (typeof input.format !== "string" || !isCanonicalFormat(input.format)) {
    throw new CartError("format_rejected", "That format is not available.");
  }
  if (typeof input.slug !== "string" || input.slug.trim() === "") {
    throw new CartError("title_rejected", "That title is not in the catalog.");
  }
  const title = findTitle(input.slug);
  if (!title) throw new CartError("title_rejected", "That title is not in the catalog.");
  if (!title.formats.includes(input.format)) {
    throw new CartError("format_rejected", "That format is not available for this title.");
  }

  const rental = storeOf(store);
  const existing = (await rental.listLines(input.memberId)).find((line) => line.slug === title.slug && line.format === input.format);
  if (existing) return existing;

  return rental.saveLine({
    id: randomUUID(),
    memberId: input.memberId,
    slug: title.slug,
    title: title.name,
    format: input.format,
    priceCents: 0,
  });
}

export async function removeCartLine(memberId: string, lineId: string, store?: RentalStore): Promise<boolean> {
  assertMemberId(memberId);
  if (typeof lineId !== "string" || lineId.trim() === "") return false;
  return storeOf(store).removeLine(memberId, lineId);
}

export async function getCart(memberId: string, store?: RentalStore): Promise<CartSnapshot> {
  assertMemberId(memberId);
  const lines = await storeOf(store).listLines(memberId);
  return { memberId, lines, count: lines.length, subtotalCents: 0 };
}

/**
 * The one function SiteHeader should call for the cart badge.
 * Returns the number of lines for this member. Quantity is not counted.
 * Call it on the server and pass the number into the header.
 */
export async function getHeaderCartCount(memberId: string, store?: RentalStore): Promise<number> {
  if (typeof memberId !== "string" || memberId.trim() === "") return 0;
  return (await storeOf(store).listLines(memberId)).length;
}
