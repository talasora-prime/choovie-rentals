// Who works here. Only an admin changes it, and nobody changes their own row, so one admin always stays.
import { and, asc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { staffSecondSteps, staffTwoStep, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { emailError, normalizeEmail, usernameFromEmail, usernameWithSuffix } from "@/lib/auth/identifiers";
import { makeStaffLink } from "@/lib/auth/reset";
import { NAME_LIMIT } from "@/lib/auth/users";
import { cleanText } from "@/lib/text";
import type { StaffMember } from "./access";
import type { FormAnswer } from "./form";
import { isId } from "./box-tx";

export type StaffRole = StaffMember["role"];
export type TeamRow = { id: string; name: string; email: string; role: StaffRole; twoStep: boolean; hasPassword: boolean };
type Answer = NonNullable<FormAnswer>;
const no = (message: string): Answer => ({ ok: false, message });
const asRole = (value: string): StaffRole | null => (value === "staff" || value === "admin" ? value : null);
const NEW_LINK = "Send them this link yourself. It works once, for 3 days, and is shown only now:";

export async function listTeam(): Promise<TeamRow[]> {
  const rows = await db()
    .select({ id: users.id, name: users.name, username: users.username, email: users.email, role: users.role, twoStep: staffTwoStep.memberId, hasPassword: sql<boolean>`${users.passwordHash} is not null` })
    .from(users)
    .leftJoin(staffTwoStep, and(eq(staffTwoStep.memberId, users.id), isNotNull(staffTwoStep.confirmedAt)))
    .where(ne(users.role, "member"))
    .orderBy(asc(users.role), asc(users.createdAt), asc(users.id));
  return rows.map(({ username, twoStep, ...row }) => ({ ...row, role: row.role as StaffRole, name: row.name?.trim() || username, twoStep: twoStep !== null }));
}

/** Every change waits for the one before it and looks again who is an admin, so two admins can't remove each other at the same moment. */
function asAdmin(actor: StaffMember, work: (tx: Tx) => Promise<Answer>): Promise<Answer> {
  return db().transaction(async (tx) => {
    const admins = await tx.select({ id: users.id }).from(users).where(eq(users.role, "admin")).orderBy(asc(users.id)).for("update");
    return admins.some(({ id }) => id === actor.id) ? work(tx) : no("Only an admin can change who works here.");
  });
}

function change(actor: StaffMember, memberId: string, work: (tx: Tx, person: { id: string; name: string; role: StaffRole }) => Promise<Answer>): Promise<Answer> {
  return asAdmin(actor, async (tx) => {
    if (memberId === actor.id) return no("You can't change your own row. Ask another admin.");
    const [row] = isId(memberId) ? await tx.select({ id: users.id, name: users.name, username: users.username, role: users.role }).from(users).where(and(eq(users.id, memberId), inArray(users.role, ["staff", "admin"]))).for("update") : [];
    return row ? work(tx, { id: row.id, name: row.name?.trim() || row.username, role: row.role as StaffRole }) : no("This person does not work here any more. Load the page again.");
  });
}

const signOut = { sessionVersion: sql`${users.sessionVersion} + 1` };

/**
 * A new account, or an account that exists. Anyone can sign up as a member with somebody else's address, so an account that exists
 * loses its password: only the person who gets the link comes in.
 */
export async function addStaff(actor: StaffMember, input: { email: string; name: string; role: string }): Promise<Answer> {
  const problem = emailError(input.email);
  if (problem) return no(problem);
  const role = asRole(input.role);
  if (!role) return no("Choose what they may do.");
  const name = cleanText(input.name);
  if (name.length > NAME_LIMIT) return no(`Use at most ${NAME_LIMIT} characters for the name.`);
  const email = normalizeEmail(input.email);
  return asAdmin(actor, async (tx) => {
    const [existing] = await tx.select({ id: users.id, role: users.role }).from(users).where(eq(users.email, email)).for("update");
    if (existing && existing.role !== "member") return no("This person works here already.");
    let id = existing?.id;
    if (id) await tx.update(users).set({ role, passwordHash: null, ...(name ? { name } : {}), ...signOut }).where(eq(users.id, id));
    const base = usernameFromEmail(email);
    for (let i = 0; !id && i < 32; i += 1) {
      const [row] = await tx.insert(users).values({ email, username: usernameWithSuffix(base, i), name: name || null, role }).onConflictDoNothing().returning({ id: users.id });
      id = row?.id;
    }
    if (!id) return no("We couldn't make that account. Try again.");
    await audit(tx, { actorId: actor.id, action: "staff.made", entity: "user", entityId: id, data: { role, was: existing ? "member" : "new" } });
    return { ok: true, message: `${name || email} can work here now.${existing ? " Their old password stopped working." : ""} ${NEW_LINK}`, copy: await makeStaffLink(tx, id) };
  });
}

export function changeRole(actor: StaffMember, input: { memberId: string; role: string }): Promise<Answer> {
  const role = asRole(input.role);
  return change(actor, input.memberId, async (tx, person) => {
    if (!role || role === person.role) return no("Nothing to change. Load the page again.");
    await tx.update(users).set({ role }).where(eq(users.id, person.id));
    await audit(tx, { actorId: actor.id, action: "staff.made", entity: "user", entityId: person.id, data: { role, was: person.role } });
    return { ok: true, message: role === "admin" ? `${person.name} is an admin now.` : `${person.name} is no admin any more.` };
  });
}

/** They keep their member account, and every device is logged out. */
export function removeStaff(actor: StaffMember, memberId: string): Promise<Answer> {
  return change(actor, memberId, async (tx, person) => {
    await tx.update(users).set({ role: "member", ...signOut }).where(eq(users.id, person.id));
    await forgetTwoStep(tx, person.id);
    await audit(tx, { actorId: actor.id, action: "staff.removed", entity: "user", entityId: person.id, data: { was: person.role } });
    return { ok: true, message: `${person.name} can't open the staff area any more.` };
  });
}

/** For somebody who forgot the password, as long as the site sends no emails. The old password works until they choose a new one. */
export function newStaffLink(actor: StaffMember, memberId: string): Promise<Answer> {
  return change(actor, memberId, async (tx, person) => {
    await audit(tx, { actorId: actor.id, action: "staff.link_made", entity: "user", entityId: person.id, data: {} });
    return { ok: true, message: `A link for ${person.name} to choose a new password. ${NEW_LINK}`, copy: await makeStaffLink(tx, person.id) };
  });
}

/** For a lost phone. They log in with the password only, and set it up again. */
export function resetTwoStep(actor: StaffMember, memberId: string): Promise<Answer> {
  return change(actor, memberId, async (tx, person) => {
    if (!(await forgetTwoStep(tx, person.id))) return no("Two-step login is off for this person.");
    await tx.update(users).set(signOut).where(eq(users.id, person.id));
    await audit(tx, { actorId: actor.id, action: "staff.two_step_reset", entity: "user", entityId: person.id, data: {} });
    return { ok: true, message: `${person.name} logs in with the password only now. Ask them to set up two-step login again.` };
  });
}

export async function forgetTwoStep(tx: Tx, memberId: string): Promise<boolean> {
  await tx.delete(staffSecondSteps).where(eq(staffSecondSteps.memberId, memberId));
  return (await tx.delete(staffTwoStep).where(eq(staffTwoStep.memberId, memberId)).returning({ id: staffTwoStep.memberId })).length > 0;
}
