import type { Metadata } from "next";
import Link from "next/link";
import { createCodeAction, switchCodeAction } from "@/app/staff/_actions/upkeep";
import { ActionForm } from "@/components/staff/ActionForm";
import { lastDay, LimitFields, stateLabel } from "@/components/staff/codes/CodeFields";
import { StaffHead, Status, Table } from "@/components/staff/parts";
import { QuickAction } from "@/components/staff/titles/StaffAction";
import "@/components/staff/titles/titles.css";
import { TextField } from "@/components/ui/Field";
import { EmptyState } from "@/components/ui/Notice";
import { now } from "@/lib/clock";
import { requireStaff } from "@/lib/staff/access";
import { dayText } from "@/lib/staff/format";
import { codeState, listCodes } from "@/lib/staff/people";

export const metadata: Metadata = { title: "Discount codes" };

export default async function CodesPage() {
  await requireStaff();
  const [codes, at] = [await listCodes(), now()];
  return (
    <>
      <StaffHead title="Discount codes">A code takes a percentage off the first month of a plan. Each member can use it once.</StaffHead>
      {codes.length === 0 ? (
        <EmptyState title="No codes yet">Make the first one below.</EmptyState>
      ) : (
        <Table label="Discount codes" head={["Code", "State", "Used", { text: "Days", className: "st-wide" }, { text: "Action", className: "st-right" }]}>
          {codes.map((code) => {
            const state = codeState(code, at);
            const last = lastDay(code);
            return (
              <tr key={code.id}>
                <td><Link className="st-link st-code" href={`/staff/codes/${code.code}`} prefetch={false}>{code.code}</Link><div className="st-dim">{code.percentOff}% off</div></td>
                <td><Status tone={state === null ? "good" : state === "used up" ? "warn" : "plain"}>{stateLabel(state)}</Status></td>
                <td className="st-num">{code.uses}{code.maxUses === null ? "" : ` of ${code.maxUses}`}</td>
                <td className="st-wide st-dim">{[code.startsAt ? `from ${dayText(code.startsAt)}` : "", last ? `until ${dayText(last)}` : ""].filter(Boolean).join(" ") || "Always"}</td>
                <td className="st-right"><QuickAction key={String(code.active)} action={switchCodeAction} undoAction={switchCodeAction} values={{ codeId: code.id, active: code.active ? "no" : "yes" }} button={code.active ? "Switch off" : "Switch on"} /></td>
              </tr>
            );
          })}
        </Table>
      )}
      <section className="st-panel" style={{ marginTop: 28 }}>
        <h2 className="st-h2">New code</h2>
        <ActionForm action={createCodeAction} button="Make the code" look="primary">
          <div className="cat-form">
            <TextField label="Code" hint="3 to 30 letters, digits or hyphens. Capitals don't matter." name="code" required minLength={3} maxLength={30} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
            <TextField label="Percent off the first month" hint="A whole number. It can't be changed later." name="percentOff" inputMode="numeric" required maxLength={3} />
            <LimitFields />
          </div>
        </ActionForm>
      </section>
    </>
  );
}
