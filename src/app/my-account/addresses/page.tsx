import type { Metadata } from "next";
import { ADDRESS_WORDS } from "@/components/account/address-words";
import { AddressLines, CopyAddressForm } from "@/components/account/Addresses";
import { accountMember } from "@/components/account/session";
import { ButtonLink, Notice } from "@/components/ui";
import { listAddresses, type AddressKind } from "@/lib/account/addresses";
import { pageMeta } from "@/lib/seo";
import { copyAddressAction } from "../actions";

export const metadata: Metadata = pageMeta({ title: "Addresses", path: "/my-account/addresses", personal: true });

const OTHER = { shipping: "billing", billing: "shipping" } as const satisfies Record<AddressKind, AddressKind>;

export default async function Page({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const member = await accountMember("/my-account/addresses");
  const [saved, { saved: justSaved }] = await Promise.all([listAddresses(member.id), searchParams]);
  const byKind = new Map(saved.map((address) => [address.kind, address]));
  return (
    <>
      <h1 className="acc-h1">Addresses</h1>
      {justSaved === "1" ? <div role="status"><Notice tone="good" title="Address saved" /></div> : null}
      <div className="acc-two">
        {(["shipping", "billing"] as const).map((kind) => {
          const address = byKind.get(kind);
          const words = ADDRESS_WORDS[kind];
          return (
            <section key={kind} aria-labelledby={`address-${kind}`} className="acc-tile">
              <div>
                <h2 id={`address-${kind}`} className="ui-h3">{words.title}</h2>
                <p className="acc-muted">{words.use}</p>
              </div>
              {address ? <AddressLines address={address} /> : <p>No address yet.</p>}
              <div className="acc-buttons">
                <ButtonLink href={`/my-account/addresses/${kind}`} look={!address && kind === "shipping" ? "primary" : "secondary"}>{address ? "Change address" : "Add address"}</ButtonLink>
                {!address && byKind.has(OTHER[kind]) ? <CopyAddressForm action={copyAddressAction} from={OTHER[kind]} to={kind} /> : null}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
