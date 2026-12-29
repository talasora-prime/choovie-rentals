import type { Metadata } from "next";
import { addStaffAction, changeStaffAction } from "@/app/staff/_actions/team";
import { ActionForm } from "@/components/staff/ActionForm";
import { StaffHead, Status } from "@/components/staff/parts";
import "@/components/staff/titles/titles.css";
import { SelectField, TextField } from "@/components/ui/Field";
import { requireStaff } from "@/lib/staff/access";
import { listTeam, type TeamRow } from "@/lib/staff/team";

export const metadata: Metadata = { title: "Staff" };

const ROLE = { staff: "Staff", admin: "Admin" };

export default async function TeamPage() {
  const me = await requireStaff("admin");
  const team = await listTeam();
  return (
    <>
      <StaffHead title="Staff">Who can open this area. Staff do the daily work. An admin also decides who works here.</StaffHead>
      <ul className="st-stack">
        {team.map((person) => (
          <li key={person.id} className="st-panel">
            <h2 className="st-h2">{person.name}{person.id === me.id ? " (you)" : ""}</h2>
            <p className="st-dim">{person.email}</p>
            <p className="st-row">
              <Status>{ROLE[person.role]}</Status>
              <Status tone={person.twoStep ? "good" : "warn"}>{person.twoStep ? "Two-step login on" : "Two-step login off"}</Status>
              {person.hasPassword ? null : <Status tone="warn">Has not chosen a password yet</Status>}
            </p>
            {person.id === me.id ? null : <Changes person={person} />}
          </li>
        ))}
      </ul>
      <section className="st-panel" style={{ marginTop: 28 }}>
        <h2 className="st-h2">Add somebody</h2>
        <ActionForm action={addStaffAction} button="Add" look="primary">
          <div className="cat-form">
            <TextField label="Name" name="name" maxLength={80} autoComplete="off" />
            <TextField label="Email" name="email" type="email" required autoComplete="off" autoCapitalize="none" spellCheck={false} />
            <SelectField label="May do" name="role" defaultValue="staff"><option value="staff">Staff: the daily work</option><option value="admin">Admin: also this page</option></SelectField>
          </div>
        </ActionForm>
      </section>
    </>
  );
}

function Changes({ person: { id, name, role, twoStep } }: { person: TeamRow }) {
  const other = role === "admin" ? "staff" : "admin";
  return (
    <details>
      <summary className="st-link">Change {name}</summary>
      <div className="st-stack" style={{ marginTop: 12 }}>
        <ActionForm action={changeStaffAction} values={{ memberId: id, what: "link" }} button="Make a link for a new password" />
        {twoStep ? <ActionForm action={changeStaffAction} values={{ memberId: id, what: "two-step" }} button="Reset two-step login" confirm={`Only when ${name} lost the phone and the spare codes. Make sure it is really them who asks.`} /> : null}
        <ActionForm action={changeStaffAction} values={{ memberId: id, what: "role", role: other }} button={other === "admin" ? "Make admin" : "Make normal staff"} confirm={other === "admin" ? `${name} can then add and remove staff, also you.` : `${name} can then no longer add or remove staff.`} />
        <ActionForm action={changeStaffAction} values={{ memberId: id, what: "remove" }} button="Remove from staff" confirm={`${name} is logged out and can't open this area any more. The member account stays.`} />
      </div>
    </details>
  );
}
