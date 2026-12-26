import type { Metadata } from "next";
import { AddressPage } from "@/components/account/AddressPage";
import { pageMeta } from "@/lib/seo";
import { saveAddressAction } from "../../actions";

export const metadata: Metadata = pageMeta({ title: "Shipping address", path: "/my-account/addresses/shipping", personal: true });

export default function Page() {
  return <AddressPage kind="shipping" action={saveAddressAction} />;
}
