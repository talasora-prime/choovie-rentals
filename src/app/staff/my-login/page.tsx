import type { Metadata } from "next";
import Link from "next/link";
import { encode } from "uqr";
import { confirmTwoStepAction, startTwoStepAction, stopTwoStepAction } from "@/app/staff/_actions/team";
import { ActionForm } from "@/components/staff/ActionForm";
import { Facts, StaffHead, Status } from "@/components/staff/parts";
import { TextField } from "@/components/ui/Field";
import { requireStaff } from "@/lib/staff/access";
import { dayText } from "@/lib/staff/format";
import { readTwoStep } from "@/lib/staff/two-step";

export const metadata: Metadata = { title: "My login" };

export default async function MyLoginPage() {
  const staff = await requireStaff();
  const twoStep = await readTwoStep(staff);
  return (
    <>
      <StaffHead title="My login">{staff.email}, {staff.role}. Change your name, email or password in <Link className="st-link" href="/my-account/account-details" prefetch={false}>My Account</Link>.</StaffHead>
      <section className="st-panel">
        <h2 className="st-h2">Two-step login</h2>
        {twoStep.state === "on" ? (
          <div className="st-stack">
            <Facts rows={[["State", <Status key="on" tone="good">On since {dayText(twoStep.since)}</Status>], ["Spare codes left", `${twoStep.spareLeft} of 8`]]} />
            <p>After your password the staff area asks for a code from your phone. For a new phone or new spare codes: switch it off, then on again.</p>
            <ActionForm key="off" action={stopTwoStepAction} button="Switch it off">
              <div className="st-short"><TextField label="Code" hint="From your phone app, or a spare code." name="code" required maxLength={20} autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} /></div>
            </ActionForm>
          </div>
        ) : twoStep.state === "setup" ? (
          <ActionForm key="confirm" action={confirmTwoStepAction} button="Switch it on" look="primary" once clear={false}>
            <p>1. Open an authenticator app on your phone, such as Google Authenticator, and scan this picture.</p>
            <QrCode text={twoStep.uri} />
            <p>No camera? Type this key into the app: <span className="st-code">{twoStep.key.match(/.{1,4}/g)!.join(" ")}</span></p>
            <div className="st-short"><TextField label="2. Type the code the app shows" name="code" required maxLength={20} inputMode="numeric" autoComplete="one-time-code" /></div>
          </ActionForm>
        ) : (
          <div className="st-stack">
            <p>Off. With it, somebody who has your password still can&apos;t open the staff area without your phone.</p>
            <ActionForm key="start" action={startTwoStepAction} button="Set it up" look="primary" />
          </div>
        )}
      </section>
    </>
  );
}

/** Drawn on the server, so the key goes nowhere else. The white edge belongs to the code: scanners need it. */
function QrCode({ text }: { text: string }) {
  const { data, size } = encode(text, { ecc: "M", border: 4 });
  const path = data.flatMap((row, y) => row.map((black, x) => (black ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return <svg className="st-qr" role="img" aria-label="QR code for your authenticator app" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges"><path d={path} fill="#000" /></svg>;
}
