import type { Metadata } from "next";
import { AddressPage } from "@/components/account/AddressPage";
import { pageMeta } from "@/lib/seo";
import { saveAddressAction } from "../../actions";

export const metadata: Metadata = pageMeta({ title: "Billing address", path: "/my-account/addresses/billing", personal: true });

export default function Page() {
  return <AddressPage kind="billing" action={saveAddressAction} />;
}
