import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CartReview } from "@/components/cart/CartReview";
import { EmptyCart } from "@/components/cart/EmptyCart";
import { resolveCartMemberId } from "@/lib/cart/member";
import { getCart } from "@/lib/cart/service";
import { getRentalStore } from "@/lib/cart/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Rental Cart" };

export default async function CartPage() {
  const memberId = await resolveCartMemberId();
  if (!memberId) redirect("/my-account?next=/cart");
  const cart = await getCart(memberId, getRentalStore());
  if (cart.count === 0) return <EmptyCart />;
  return <CartReview memberId={memberId} lines={cart.lines} count={cart.count} />;
}
