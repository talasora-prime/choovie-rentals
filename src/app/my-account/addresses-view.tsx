import Link from "next/link";
import type { AddressRecord } from "@/lib/account/addresses";
import { AccountIcon } from "./account-icon";
import { SavedNotice } from "./saved-notice";
import { accountMotionClass } from "./ui";

export function addressSavedNotice(saved: string | undefined) {
  if (saved === "billing") return "Billing address saved.";
  if (saved === "shipping") return "Shipping address saved.";
  return null;
}
function AddressLines({ address }: { address: AddressRecord }) {
  return (
    <p className="break-words text-sm leading-[23px] text-white">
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
      <br />
      {address.country}
      {address.phone ? (
        <>
          <br />
          {address.phone}
        </>
      ) : null}
    </p>
  );
}

function Panel({ kind, address }: { kind: "billing" | "shipping"; address: AddressRecord | null }) {
  const billing = kind === "billing";
  const href = billing ? "/my-account/addresses/billing" : "/my-account/addresses/shipping";
  const title = billing ? "Billing address" : "Shipping address";
  return (
    <article className="flex min-w-0 flex-col gap-6 rounded-xl border border-[#302c42] bg-[#0c0925] p-6 sm:p-7">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold leading-6">{title}</h3>
          <p className="mt-1.5 text-xs leading-[18px] text-muted">{billing ? "For payment and billing details" : "Where your orders will be delivered"}</p>
        </div>
        <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-[#14112e]">
          <AccountIcon name={billing ? "receipt-text" : "package"} className="size-[22px]" />
        </span>
      </div>
      <div className="h-px bg-[#302c42]" />
      {address ? (
        <div className="grid gap-2.5">
          <p className="w-fit rounded bg-[#14112e] px-2 py-1 text-xs text-muted">Saved</p>
          <AddressLines address={address} />
        </div>
      ) : (
        <div className="grid gap-2.5">
          <p className="w-fit rounded bg-[#14112e] px-2 py-1 text-xs text-muted">Not set</p>
          <p className="text-base font-semibold leading-6">{billing ? "No billing address yet" : "No shipping address yet"}</p>
          <p className="text-sm font-light leading-[23px] text-[#c2bfd0]">You have not set up this type of address yet.</p>
        </div>
      )}
      <Link href={href} className={`btn mt-auto h-[52px] justify-center rounded-lg hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] active:scale-[0.98] ${accountMotionClass}`}>
        {address ? `Edit ${kind} address` : `Add ${kind} address`}
      </Link>
    </article>
  );
}

export function AddressesView({ addresses, notice = null }: { addresses: AddressRecord[]; notice?: string | null }) {
  const billing = addresses.find((address) => address.kind === "billing") ?? null;
  const shipping = addresses.find((address) => address.kind === "shipping") ?? null;
  return (
    <section className="grid min-w-0 gap-6">
      <div className="grid gap-2">
        <h2 className="text-[22px] font-semibold leading-[30px]">Addresses</h2>
        <p className="text-base leading-[26px] text-muted">The following addresses will be used on the checkout page by default.</p>
        {notice ? <SavedNotice id="address-saved">{notice}</SavedNotice> : null}
      </div>
      <div className="grid items-stretch gap-6 md:grid-cols-2">
        <Panel kind="billing" address={billing} />
        <Panel kind="shipping" address={shipping} />
      </div>
      <p className="flex items-start gap-2 text-xs leading-[18px] text-muted">
        <AccountIcon name="info" className="mt-0.5 size-4 shrink-0" />
        Save your addresses once for a quicker checkout next time.
      </p>
    </section>
  );
}
