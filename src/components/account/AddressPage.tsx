import { listAddresses, type AddressKind } from "@/lib/account/addresses";
import { ADDRESS_WORDS } from "./address-words";
import { AddressForm } from "./Addresses";
import type { FormAction } from "./form-state";
import { accountMember } from "./session";

export async function AddressPage({ kind, action }: { kind: AddressKind; action: FormAction }) {
  const member = await accountMember(`/my-account/addresses/${kind}`);
  const address = (await listAddresses(member.id)).find((saved) => saved.kind === kind) ?? null;
  return (
    <>
      <h1 className="acc-h1">{ADDRESS_WORDS[kind].title}</h1>
      <AddressForm kind={kind} address={address} name={member.name ?? ""} action={action} />
    </>
  );
}
