// npm run compare -- --base https://example.com [--name new|first|original] [--title made]
// Pictures and axe first (pages side by side), then speed (one page at a time), then the sheets and tables.
// See docs/evidence/compare/README.md for all options.
import { mkdirSync } from "node:fs";
import { options, readResults, saveSite, type Options } from "./common";
import { takePictures } from "./pictures";
import { writeReport } from "./report";
import { makeSheets } from "./sheets";
import { measureSpeed } from "./speed";

const STEPS = ["pictures", "speed", "sheets"];

async function main() {
  const o = options();
  const steps = o.only ? o.only.split(",") : STEPS;
  const unknown = steps.filter((s) => !STEPS.includes(s));
  if (unknown.length) throw new Error(`--only knows ${STEPS.join(", ")}, not ${unknown.join(", ")}`);
  const visits = steps.some((s) => s !== "sheets");
  if (visits && !o.base) throw new Error("Say which site: --base https://...");
  mkdirSync(o.out, { recursive: true });
  if (visits && readResults(o.out).sites.original?.base === o.base && o.name !== "original") throw new Error("That is the address of the original: use --name original --gentle");
  if (o.name === "original" && visits && !o.gentle) throw new Error("The original is not ours: use --gentle");
  if (steps.includes("pictures")) await takePictures(o as Options);
  if (steps.includes("speed")) await measureSpeed(o as Options);
  if (visits && o.note) saveSite(o as Options, {});
  await makeSheets(o.out);
  writeReport(o.out);
  console.log(`Done: ${o.out}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
