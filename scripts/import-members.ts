// Members of the old shop: npm run import-members -- members.csv        only looks and reports
//                         npm run import-members -- members.csv --save  brings them over
// "-" reads the file from stdin, so it never has to lie on the server. Nobody gets an email, and no password comes along:
// members choose one with "Lost your password?". Accounts that are here already are not touched, so it can run again.
import { readFile } from "node:fs/promises";
import { text } from "node:stream/consumers";
import { parseArgs } from "node:util";
import { closeDb } from "../src/db";
import { readCsv } from "../src/lib/members/csv";
import { importMembers } from "../src/lib/members/import";

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { save: { type: "boolean", default: false } } });
  if (positionals.length !== 1) throw new Error("Use: npm run import-members -- <file.csv or -> [--save]");
  const file = positionals[0]!;
  const report = await importMembers(readCsv(file === "-" ? await text(process.stdin) : await readFile(file, "utf8")), { save: values.save });
  const which = (numbers: number[]) => (numbers.length ? `${numbers.length} (members ${numbers.slice(0, 50).join(", ")}${numbers.length > 50 ? " and more" : ""} in the file)` : "0");
  console.log(`${values.save ? "Added" : "Would add"}: ${report.added}`);
  console.log(`Already here, not touched: ${report.alreadyHere}`);
  console.log(`Get another login name, the email address works too: ${which(report.newLoginName)}`);
  console.log(`Address left out, the member types it at checkout: ${which(report.addressLeftOut)}`);
  console.log(`Left out, no usable email address: ${which(report.badEmail)}`);
  console.log(`Left out, the same email address again: ${which(report.twiceInFile)}`);
  if (!values.save) console.log("Nothing was saved. Run it again with --save.");
  await closeDb();
}

main().catch((error) => {
  // Not the whole error: Postgres puts the values of a refused row in its `detail`.
  console.error(`Nothing was saved. ${error?.cause?.code ? `The database refused a row (${error.cause.code}).` : (error?.message ?? "Unknown error")}`);
  process.exit(1);
});
