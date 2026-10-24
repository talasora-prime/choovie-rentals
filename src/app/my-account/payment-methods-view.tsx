import Link from "next/link";
import type { PaymentMethodRecord } from "@/lib/account/payment-methods";
import { AccountIcon } from "./account-icon";
import { accountMotionClass } from "./ui";

export function PaymentMethodsView({ methods }: { methods: PaymentMethodRecord[] }) {
  return (
    <section className="grid min-w-0 gap-6">
      <div className="grid gap-2">
        <h2 className="text-[22px] font-semibold leading-[30px]">Payment methods</h2>
        <p className="text-sm font-light leading-[23px] text-muted">Add a credit or debit card for future payments.</p>
      </div>
      <div className="grid gap-6 rounded-lg border border-[#302c42] bg-[#0d0a23] p-6 sm:p-7">
        <div className="flex items-center gap-3">
          <AccountIcon name="payment-card" className="size-5" />
          <h3 className="text-base font-semibold leading-6">Saved payment methods</h3>
        </div>
        <div className="h-px bg-[#302c42]" />
        {methods.length === 0 ? (
          <div className="grid gap-4 py-4">
            <p className="text-[22px] font-semibold leading-[30px]">No saved methods found.</p>
            <p className="text-sm font-light leading-[23px] text-muted">Add a credit or debit card for future payments.</p>
            <Link href="/my-account/payment-methods/add" className={`btn h-[46px] w-full justify-center rounded hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] active:scale-[0.98] sm:w-fit ${accountMotionClass}`}>
              Add payment method
            </Link>
          </div>
        ) : (
          <div className="grid gap-4">
            <ul className="grid gap-3">
              {methods.map((method) => (
                <li key={method.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#302c42] bg-[#07051c] px-4 py-3 text-sm">
                  <span>
                    {method.brand} ending {method.last4}
                    <span className="text-muted">
                      {" "}
                      · expires {method.expMonth}/{method.expYear}
                    </span>
                  </span>
                  {method.isDefault ? <span className="text-xs text-gold">Default</span> : null}
                </li>
              ))}
            </ul>
            <Link href="/my-account/payment-methods/add" className={`btn h-[46px] w-full justify-center rounded hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] active:scale-[0.98] sm:w-fit ${accountMotionClass}`}>
              Add payment method
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
