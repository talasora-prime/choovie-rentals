import { describe, expect, it } from "vitest";
import { assertServerOwnsPrice } from "@/lib/cart/price";
import { addCartLine, getCart, getHeaderCartCount, removeCartLine } from "@/lib/cart/service";
import { MemoryRentalStore } from "@/lib/cart/store";
import { CartError } from "@/lib/cart/types";

const memberA = "member-a";
const memberB = "member-b";

function store() {
  return new MemoryRentalStore();
}

describe("cart lines", () => {
  it("keeps the catalog title and the canonical format", async () => {
    const rental = store();
    const line = await addCartLine({ memberId: memberA, slug: "signal", format: "Blu-Ray + Blu-Ray 3D" }, rental);
    expect(line.title).toBe("Signal");
    expect(line.format).toBe("Blu-Ray + Blu-Ray 3D");
    expect(line.priceCents).toBe(0);
    expect((await getCart(memberA, rental)).lines).toEqual([line]);
  });

  it("rejects formats outside the canonical four", async () => {
    const rental = store();
    for (const format of ["dvd", "Blu-ray", "4k", "VHS", "Blu-Ray+Blu-Ray 3D"]) {
      await expect(addCartLine({ memberId: memberA, slug: "made", format }, rental)).rejects.toThrow(CartError);
    }
    expect(await getHeaderCartCount(memberA, rental)).toBe(0);
  });

  it("rejects a format the title does not offer", async () => {
    const rental = store();
    await expect(addCartLine({ memberId: memberA, slug: "signal", format: "DVD" }, rental)).rejects.toThrow(/not available for this title/);
    expect((await getCart(memberA, rental)).count).toBe(0);
  });

  it("rejects a client price that is not zero and ignores an explicit zero", async () => {
    for (const body of [
      { unitPriceCents: 1 },
      { priceCents: 1 },
      { price: 499 },
      { amount: 0.01 },
      { unitPriceCents: "0" },
      { priceCents: null },
    ]) {
      expect(() => assertServerOwnsPrice(body)).toThrow(CartError);
    }
    expect(() => assertServerOwnsPrice({ unitPriceCents: 0, priceCents: 0, price: 0, amount: 0 })).not.toThrow();
    expect(() => assertServerOwnsPrice({})).not.toThrow();
    const rental = store();
    expect((await addCartLine({ memberId: memberA, slug: "paper-moons", format: "DVD" }, rental)).priceCents).toBe(0);
    expect((await getCart(memberA, rental)).lines).toHaveLength(1);
  });

  it("adds one line per title and format and counts lines", async () => {
    const rental = store();
    const first = await addCartLine({ memberId: memberA, slug: "the-long-field", format: "DVD" }, rental);
    const again = await addCartLine({ memberId: memberA, slug: "the-long-field", format: "DVD" }, rental);
    const otherFormat = await addCartLine({ memberId: memberA, slug: "the-long-field", format: "Blu-Ray" }, rental);
    expect(again.id).toBe(first.id);
    expect(otherFormat.id).not.toBe(first.id);
    expect(await getHeaderCartCount(memberA, rental)).toBe(2);
    expect((await getCart(memberA, rental)).count).toBe(2);
    expect((await getCart(memberA, rental)).subtotalCents).toBe(0);
  });

  it("removes only the requested line", async () => {
    const rental = store();
    const dvd = await addCartLine({ memberId: memberA, slug: "the-long-field", format: "DVD" }, rental);
    const blu = await addCartLine({ memberId: memberA, slug: "the-long-field", format: "Blu-Ray" }, rental);
    expect(await removeCartLine(memberA, dvd.id, rental)).toBe(true);
    expect((await getCart(memberA, rental)).lines.map((line) => line.id)).toEqual([blu.id]);
    expect(await removeCartLine(memberA, dvd.id, rental)).toBe(false);
  });

  it("does not read or change another member's cart", async () => {
    const rental = store();
    const line = await addCartLine({ memberId: memberA, slug: "made", format: "4K UHD" }, rental);
    expect((await getCart(memberB, rental)).lines).toEqual([]);
    expect(await getHeaderCartCount(memberB, rental)).toBe(0);
    expect(await removeCartLine(memberB, line.id, rental)).toBe(false);
    expect((await getCart(memberA, rental)).lines).toHaveLength(1);
  });

  it("names getHeaderCartCount as the header badge function", () => {
    expect(getHeaderCartCount.name).toBe("getHeaderCartCount");
  });

});
