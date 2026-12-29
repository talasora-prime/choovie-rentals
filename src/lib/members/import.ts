// Brings the members of the WordPress shop over, from a CSV with WordPress and WooCommerce's own field names: user_email, user_login,
// first_name, last_name, display_name, user_registered, shipping_address_1, billing_city and so on.
// Accounts and addresses only. Plans, saved cards, queues and discs at home need Choovie's real export and their decision first.
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { parseAddress, saveAddress, type AddressKind } from "@/lib/account/addresses";
import { audit } from "@/lib/audit";
import { emailError, normalizeEmail, usernameError, usernameFromEmail, usernameWithSuffix } from "@/lib/auth/identifiers";
import { NAME_LIMIT } from "@/lib/auth/users";
import { now } from "@/lib/clock";
import { cleanText } from "@/lib/text";

type Row = Record<string, string>;
/** The numbers count the members in the file, from 1. Never a name or an address: this is printed. */
export type ImportReport = { added: number; alreadyHere: number; newLoginName: number[]; badEmail: number[]; twiceInFile: number[]; addressLeftOut: number[] };

class TryOut extends Error {}

/** Everything or nothing. Without `save` it does the same work and takes it back, so the report is what would really happen. */
export async function importMembers(rows: Row[], { save }: { save: boolean }): Promise<ImportReport> {
  if (!rows.length) throw new Error("The file has no members.");
  if (!("user_email" in rows[0]!)) throw new Error(`The file has no column user_email. It has: ${Object.keys(rows[0]!).join(", ").slice(0, 300)}`);
  const report: ImportReport = { added: 0, alreadyHere: 0, newLoginName: [], badEmail: [], twiceInFile: [], addressLeftOut: [] };
  try {
    await db().transaction(async (tx) => {
      const known = await tx.select({ email: users.email, username: sql<string>`lower(${users.username})` }).from(users);
      const here = new Set(known.map(({ email }) => email));
      const names = new Set(known.map(({ username }) => username));
      const seen = new Set<string>();
      for (const [index, row] of rows.entries()) {
        const n = index + 1;
        const email = normalizeEmail(row.user_email ?? "");
        if (emailError(email)) { report.badEmail.push(n); continue; }
        if (seen.has(email)) { report.twiceInFile.push(n); continue; }
        seen.add(email);
        if (here.has(email)) { report.alreadyHere += 1; continue; }

        let username = row.user_login ?? "";
        if (usernameError(username) || names.has(username.toLowerCase())) {
          // An email address as the login name keeps working: members log in with either.
          if (normalizeEmail(username) !== email) report.newLoginName.push(n);
          const base = usernameFromEmail(email);
          let attempt = 0;
          do username = usernameWithSuffix(base, attempt++); while (names.has(username.toLowerCase()));
        }
        names.add(username.toLowerCase());
        const name = cleanText([row.first_name, row.last_name].filter(Boolean).join(" ") || row.display_name).slice(0, NAME_LIMIT);
        const [member] = await tx.insert(users).values({ email, username, name: name || null, createdAt: registered(row.user_registered) }).returning({ id: users.id });
        for (const kind of ["shipping", "billing"] as const) {
          const address = addressOf(row, kind, name);
          if (!address) continue;
          const checked = parseAddress(address);
          if (checked.ok) await saveAddress(member!.id, checked.value, tx);
          else if (report.addressLeftOut.at(-1) !== n) report.addressLeftOut.push(n);
        }
        report.added += 1;
      }
      await audit(tx, { actorId: null, action: "members.imported", entity: "job", entityId: "members", data: { count: report.added } });
      if (!save) throw new TryOut();
    });
  } catch (error) {
    if (!(error instanceof TryOut)) throw error;
  }
  return report;
}

/** WordPress writes "2024-05-01 12:30:00" in UTC. */
function registered(value = ""): Date {
  const at = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? new Date(`${value.replace(" ", "T")}Z`) : null;
  return at && !Number.isNaN(at.getTime()) && at < now() ? at : now();
}

function addressOf(row: Row, kind: AddressKind, name: string) {
  const field = (key: string) => row[`${kind}_${key}`] ?? "";
  if (!field("address_1") && !field("city") && !field("postcode")) return null;
  // Another country is refused below: Choovie ships inside the United States only.
  const region = field("country") && field("country").toUpperCase() !== "US" ? "" : field("state");
  return { kind, fullName: [field("first_name"), field("last_name")].filter(Boolean).join(" ") || name, line1: field("address_1"), line2: field("address_2"), city: field("city"), region, postalCode: field("postcode"), phone: field("phone") };
}
