// Members in every state for accessibility.spec.ts, made by scripts/dev/account-states.ts. Playwright runs the default function
// once before all tests. That script only works in a lane's own database, named choovie_ and one letter; elsewhere these tests are skipped.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { E2E } from "./accessibility-pages";

export const PASSWORD = "shelf-and-box-7";

export function makeMembers(prefix: string, ...states: string[]): void {
  // As old as today: the server under test has the real clock.
  const today = new Date().toISOString().slice(0, 10);
  execFileSync(process.execPath, ["--env-file-if-exists=.env", "--import", "tsx", "scripts/dev/account-states.ts", today, prefix, ...states], { stdio: "pipe" });
}

export default function setup(): () => void {
  const logins = mkdtempSync(join(tmpdir(), "choovie-e2e-logins-"));
  process.env.E2E_LOGINS = logins;
  try {
    makeMembers(E2E);
  } catch (error) {
    if (process.env.CI) throw error;
    process.env.E2E_NO_MEMBERS = "1";
    console.warn(`No members for the accessibility tests, so they are skipped. ${String((error as { stderr?: unknown }).stderr ?? error).split("\n").find((line) => line.includes("Error:")) ?? ""}`);
  }
  return () => rmSync(logins, { recursive: true });
}
