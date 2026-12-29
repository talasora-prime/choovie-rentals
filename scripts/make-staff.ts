// Make a staff or admin account: npm run make-staff -- someone@example.com [--admin] [--name "Ada"] [--out ./ada.txt]
// For the only admin who lost the phone and the spare codes: npm run make-staff -- someone@example.com --reset-two-step
// The password is only written to the --out file (mode 600). An existing account without --out keeps its password.
import { parseArgs } from "node:util";
import { closeDb } from "../src/db";
import { makeStaff, resetTwoStepByEmail } from "../src/lib/staff/make-staff";

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { admin: { type: "boolean", default: false }, out: { type: "string" }, name: { type: "string" }, "reset-two-step": { type: "boolean", default: false } } });
  const email = positionals[0];
  if (!email || positionals.length > 1) throw new Error("Use: npm run make-staff -- <email> [--admin] [--name <name>] [--out <new file>], or <email> --reset-two-step");
  if (values["reset-two-step"]) {
    const reset = await resetTwoStepByEmail(email);
    console.log(reset ? "Two-step login is off for this account. It logs in with the password only." : "This account has no two-step login.");
    return closeDb();
  }
  const role = values.admin ? "admin" : "staff";
  const { created, passwordWritten } = await makeStaff({ email, role, out: values.out, name: values.name });
  console.log(`${created ? "Created" : "Updated"} one ${role} account.${passwordWritten ? ` Its password is in ${values.out}. Delete the file after the first login.` : " Its password did not change."}`);
  await closeDb();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
