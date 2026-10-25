import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionMember } from "@/lib/account/member";
import { listMemberOrders } from "@/lib/account/orders";
import { dollars } from "@/lib/plans";
import { AccountIcon } from "../account-icon";
import { accountMotionClass } from "../ui";

export default async function OrdersPage() {
  const member = await getSessionMember();
  if (!member) redirect("/my-account?next=/my-account/orders");
  const orders = await listMemberOrders(member.id);
  return (
    <section className="grid min-w-0 gap-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold leading-6">Orders</h2>
        <AccountIcon name="shopping-bag" className="size-5" />
      </div>
      {orders.length === 0 ? (
        <>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-[#302c42] bg-[#0d0a23] px-4 py-3">
            <p className="flex min-w-0 flex-1 items-center gap-3 text-sm">
              <AccountIcon name="bell" className="size-[18px] shrink-0" />
              No order has been made yet.
            </p>
            <Link href="/product-type/movies" className="btn shrink-0">
              Browse products
            </Link>
          </div>
          <div className="grid gap-2">
            <p className="text-base leading-[26px]">No orders have been made yet.</p>
            <p className="text-sm leading-[23px] text-muted">Your order history will appear here after your first purchase.</p>
          </div>
          <Link href="/product-type/movies" className={`inline-flex h-11 items-center gap-2 rounded-sm text-sm font-medium text-gold hover:text-[#feba55] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] ${accountMotionClass}`}>
            Browse products
            <AccountIcon name="arrow-right" />
          </Link>
        </>
      ) : (
        <ul className="grid gap-3">
          {orders.map((order) => (
            <li key={order.id} className="break-all rounded-lg border border-[#302c42] bg-[#0d0a23] px-4 py-3 text-sm">
              {order.createdAt.slice(0, 10)} · Placed · not shipped · {dollars(order.totalCents)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
