import Link from "next/link";
import type { AddressRecord } from "@/lib/account/addresses";
import type { AccountDashboard } from "@/lib/account/dashboard";
import type { MemberOrder } from "@/lib/account/orders";
import { dollars } from "@/lib/plans";
import { AccountIcon } from "./account-icon";
import { accountCardClass, accountInsetClass, accountLibreClass, accountMotionClass, accountSoraClass } from "./ui";

function memberName(dashboard: AccountDashboard) {
  return dashboard.member.name?.trim() || dashboard.member.username;
}

function addressLines(kind: "billing" | "shipping", dashboard: AccountDashboard) {
  return dashboard.addresses.find((address) => address.kind === kind) ?? null;
}

function AddressCopy({ address }: { address: AddressRecord }) {
  return (
    <p className={`break-words text-sm font-light leading-[23px] text-white ${accountSoraClass}`}>
      {address.fullName}
      <br />
      {address.line1}
      {address.line2 ? (
        <>
          <br />
          {address.line2}
        </>
      ) : null}
      <br />
      {address.city}, {address.region} {address.postalCode}
    </p>
  );
}

function orderLine(order: MemberOrder) {
  return `${order.createdAt.slice(0, 10)} · Placed · not shipped · ${dollars(order.totalCents)}`;
}

function TextAction({ href, icon, children, className = "" }: { href: string; icon: string; children: string; className?: string }) {
  return (
    <Link href={href} className={`inline-flex h-11 items-center gap-2 rounded-sm text-sm font-medium leading-5 text-gold hover:text-[#feba55] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] active:scale-[0.98] ${accountLibreClass} ${accountMotionClass} ${className}`}>
      {children}
      <AccountIcon name={icon} />
    </Link>
  );
}

export function DashboardView({
  dashboard,
  logout,
}: {
  dashboard: AccountDashboard;
  logout: () => Promise<void>;
}) {
  const billing = addressLines("billing", dashboard);
  const shipping = addressLines("shipping", dashboard);
  const subscription = dashboard.planStatus.subscription;
  const selected = dashboard.planStatus.selectedPlan;
  const name = memberName(dashboard);
  return (
    <div className="grid min-w-0 gap-6">
      <div className="grid gap-2">
        <h2 className={`text-[22px] font-semibold leading-[30px] ${accountSoraClass}`}>Hello, {name}.</h2>
        <div className={`flex flex-wrap items-center gap-1.5 text-sm font-light leading-[23px] text-muted ${accountSoraClass}`}>
          <p>Not {name}?</p>
          <form action={logout}>
            <button type="submit" className={`inline-flex h-11 items-center text-sm font-medium leading-5 text-gold hover:text-[#feba55] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] active:scale-[0.98] ${accountLibreClass} ${accountMotionClass}`}>
              Log out
            </button>
          </form>
        </div>
      </div>
      <div className="grid min-w-0 gap-4 md:grid-cols-2 md:gap-6">
        <section className={`${accountCardClass} grid gap-5`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className={`text-base font-semibold leading-6 ${accountSoraClass}`}>Orders</h2>
            <AccountIcon name="shopping-bag" className="size-5" />
          </div>
          {dashboard.orders.length === 0 ? (
            <div className="grid gap-2">
              <p className={`text-base font-normal leading-[26px] ${accountLibreClass}`}>No orders have been made yet.</p>
              <p className={`text-sm font-light leading-[23px] text-muted ${accountSoraClass}`}>Your order history will appear here after your first purchase.</p>
            </div>
          ) : (
            <ul className={`grid gap-2 text-sm leading-[23px] ${accountLibreClass}`}>
              {dashboard.orders.map((order) => (
                <li key={order.id} className="break-all">
                  {orderLine(order)}
                </li>
              ))}
            </ul>
          )}
          {dashboard.orders.length === 0 ? (
            <TextAction href="/product-type/movies" icon="arrow-right">
              Browse products
            </TextAction>
          ) : (
            <TextAction href="/my-account/orders" icon="arrow-right">
              View orders
            </TextAction>
          )}
        </section>
        <section className={`${accountCardClass} grid gap-5`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className={`text-base font-semibold leading-6 ${accountSoraClass}`}>My Subscriptions</h2>
            <AccountIcon name="clapperboard" className="size-5" />
          </div>
          {subscription ? (
            <p className={`text-base font-normal leading-[26px] ${accountLibreClass}`}>
              {subscription.plan.name} is {subscription.status}. {dollars(subscription.plan.priceCents)}/month. {subscription.plan.discsPerMonth} discs a month, {subscription.plan.atATime} at a time, {subscription.plan.ordersPerMonth} orders a month.
            </p>
          ) : (
            <div className="grid gap-2">
              <p className={`text-base font-normal leading-[26px] ${accountLibreClass}`}>You have no subscriptions.</p>
              <p className={`text-sm font-light leading-[23px] text-muted ${accountSoraClass}`}>
                {selected
                  ? `Selected plan: ${selected.name} (${dollars(selected.priceCents)}/month).`
                  : "Choose a plan to explore Movie Queue."}
              </p>
            </div>
          )}
          <TextAction href="/my-account/subscriptions" icon="arrow-right">
            Manage subscription
          </TextAction>
        </section>
      </div>
      <section className={`${accountCardClass} grid gap-5`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="grid min-w-0 gap-1.5">
            <h2 className={`text-base font-semibold leading-6 ${accountSoraClass}`}>Addresses</h2>
            <p className={`text-sm font-light leading-[23px] text-muted ${accountSoraClass}`}>These addresses will be used at checkout by default.</p>
          </div>
          <TextAction href="/my-account/addresses" icon="arrow-right">
            Manage addresses
          </TextAction>
        </div>
        <div className="grid gap-4 md:grid-cols-2 md:gap-5">
          <div className={`${accountInsetClass} grid gap-4`}>
            <p className={`flex items-center gap-2.5 text-sm font-medium leading-5 ${accountLibreClass}`}>
              <AccountIcon name="file-text" className="size-[18px]" />
              Billing address
            </p>
            {billing ? <AddressCopy address={billing} /> : <p className={`text-sm font-light leading-[23px] text-muted ${accountSoraClass}`}>You have not set up this type of address yet.</p>}
            <TextAction href="/my-account/addresses/billing" icon={billing ? "arrow-right" : "plus"}>
              {billing ? "Edit billing address" : "Add billing address"}
            </TextAction>
          </div>
          <div className={`${accountInsetClass} grid gap-4`}>
            <p className={`flex items-center gap-2.5 text-sm font-medium leading-5 ${accountLibreClass}`}>
              <AccountIcon name="map-pin" className="size-[18px]" />
              Shipping address
            </p>
            {shipping ? <AddressCopy address={shipping} /> : <p className={`text-sm font-light leading-[23px] text-muted ${accountSoraClass}`}>You have not set up this type of address yet.</p>}
            <TextAction href="/my-account/addresses/shipping" icon={shipping ? "arrow-right" : "plus"}>
              {shipping ? "Edit shipping address" : "Add shipping address"}
            </TextAction>
          </div>
        </div>
      </section>
      <div className="grid min-w-0 gap-4 md:grid-cols-2 md:gap-6">
        <section className={`${accountCardClass} grid content-start gap-4`}>
          <div className="flex items-start justify-between gap-3">
            <h2 className={`text-base font-semibold leading-6 ${accountSoraClass}`}>Account details</h2>
            <AccountIcon name="user-round-card" className="size-5" />
          </div>
          <p className="grid gap-1">
            <span className={`text-xs leading-[18px] text-muted ${accountLibreClass}`}>Email address</span>
            <span className={`break-all text-sm font-medium leading-5 ${accountLibreClass}`}>{dashboard.member.email}</span>
          </p>
          <TextAction href="/my-account/account-details" icon="arrow-right">
            Edit details & password
          </TextAction>
        </section>
        <section className={`${accountCardClass} grid content-between gap-4`}>
          <div className="flex items-start justify-between gap-3">
            <h2 className={`text-base font-semibold leading-6 ${accountSoraClass}`}>Payment methods</h2>
            <AccountIcon name="credit-card" className="size-5" />
          </div>
          {dashboard.paymentMethods.length === 0 ? (
            <p className={`text-sm font-light leading-[23px] text-muted ${accountSoraClass}`}>Add a credit or debit card for future payments.</p>
          ) : (
            <ul className={`grid gap-2 text-sm leading-[23px] ${accountLibreClass}`}>
              {dashboard.paymentMethods.map((method) => (
                <li key={method.id}>
                  {method.brand} ending {method.last4}
                  {method.isDefault ? " (default)" : ""}
                </li>
              ))}
            </ul>
          )}
          <TextAction href={dashboard.paymentMethods.length === 0 ? "/my-account/payment-methods/add" : "/my-account/payment-methods"} icon={dashboard.paymentMethods.length === 0 ? "plus" : "arrow-right"}>
            {dashboard.paymentMethods.length === 0 ? "Add payment method" : "Payment methods"}
          </TextAction>
        </section>
      </div>
    </div>
  );
}
