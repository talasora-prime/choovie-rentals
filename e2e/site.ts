// Every journey test gets a shop of its own: a copy of the seeded database, its own server and a clock it can move.
// So the tests can run side by side, in any order, and never touch your data.
import { execFile, fork, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { BrowserContext, Page } from "@playwright/test";
import postgres from "postgres";
import { collectErrors, expect, test as base } from "./helpers";

const run = promisify(execFile);
try { process.loadEnvFile(); } catch { /* CI has no .env */ }

const TEMPLATE = "journey_template";
const SEARCH = "journey";

/** The same server as DATABASE_URL with another database. */
function urlOf(database: string): string {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set.");
  const url = new URL(process.env.DATABASE_URL);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) throw new Error("The journey tests make and drop databases: only on this machine.");
  url.pathname = `/${url.pathname.slice(1)}_${database}`;
  return url.href;
}
const nameOf = (url: string) => new URL(url).pathname.slice(1);

async function admin(work: (sql: postgres.Sql) => Promise<unknown>): Promise<void> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => undefined });
  try { await work(sql); } finally { await sql.end(); }
}
const drop = (sql: postgres.Sql, name: string) => sql`drop database if exists ${sql(name)} with (force)`;

/** Once per run: the database and the search index every shop is copied from. */
export async function makeTemplate(): Promise<void> {
  const url = urlOf(TEMPLATE);
  await admin(async (sql) => {
    await drop(sql, nameOf(url));
    await sql`create database ${sql(nameOf(url))}`;
  });
  const env = { ...process.env, DATABASE_URL: url, TYPESENSE_COLLECTION: SEARCH };
  for (const script of ["migrate", "import-catalog", "index-search"]) await run("node", ["--import", "tsx", `scripts/${script}.ts`], { env });
}

export type DailyCounts = Record<string, number>;

export class Site {
  private readonly contexts = new Set<BrowserContext>();
  private constructor(readonly url: string, readonly sql: postgres.Sql, private readonly server: ChildProcess, private readonly env: NodeJS.ProcessEnv, private ahead: number) {}

  /** `settings` go over .env. An empty value switches something off. */
  static async open(log: string, start: Date, settings: Record<string, string> = {}): Promise<Site> {
    const databaseUrl = urlOf(`journey_${randomBytes(4).toString("hex")}`);
    await admin((sql) => sql`create database ${sql(nameOf(databaseUrl))} template ${sql(nameOf(urlOf(TEMPLATE)))}`);
    const probe = createServer().listen(0, "127.0.0.1");
    await once(probe, "listening");
    const { port } = probe.address() as AddressInfo;
    await new Promise((done) => probe.close(done));
    const url = `http://127.0.0.1:${port}`;
    const env = {
      ...process.env, DATABASE_URL: databaseUrl, DATABASE_POOL: "4", TYPESENSE_COLLECTION: SEARCH, PORT: String(port), HOSTNAME: "127.0.0.1", NODE_ENV: "production" as const,
      APP_URL: url, AUTH_URL: url, AUTH_TRUST_HOST: "true", JOBS_SECRET: randomBytes(16).toString("hex"),
      EMAIL_PROVIDER: "none", EMAIL_DELIVERY: "", CONTACT_DELIVERY: "", ...settings,
    };
    const server = fork(".next/standalone/server.js", { env, execArgv: ["--import", path.resolve("e2e/fake-clock.mjs")], stdio: ["ignore", "pipe", "pipe", "ipc"] });
    const output = createWriteStream(log);
    server.stdout!.pipe(output, { end: false });
    server.stderr!.pipe(output, { end: false });
    const site = new Site(url, postgres(databaseUrl, { max: 2 }), server, env, 0);
    try {
      await site.setClock(start);
      await expect(async () => expect((await fetch(`${url}/api/health`)).status).toBe(200)).toPass({ timeout: 20_000, intervals: [100] });
      return site;
    } catch (error) {
      await site.close();
      throw error;
    }
  }

  now = () => new Date(Date.now() + this.ahead);

  /** The server and every open browser window get the new time. Logins end on their own when it jumps far enough. */
  async setClock(to: Date): Promise<void> {
    this.ahead = to.getTime() - Date.now();
    const answer = once(this.server, "message", { signal: AbortSignal.timeout(20_000) });
    this.server.send({ setClock: to.getTime() });
    await answer;
    for (const context of this.contexts) await context.clock.setSystemTime(to);
  }

  /** Same hour, `days` later. */
  addDays = (days: number) => this.setClock(new Date(this.now().getTime() + days * 86_400_000));

  async watch(context: BrowserContext): Promise<void> {
    this.contexts.add(context);
    context.on("close", () => this.contexts.delete(context));
    await context.clock.setSystemTime(this.now());
  }

  /** What the timer on the server calls once a day. */
  async daily(): Promise<DailyCounts> {
    const response = await fetch(`${this.url}/api/jobs/daily`, { method: "POST", headers: { Authorization: `Bearer ${this.env.JOBS_SECRET}` } });
    const answer = (await response.json()) as { ran?: boolean; result?: DailyCounts };
    expect(answer, "the daily job").toMatchObject({ ran: true, result: { errors: 0 } });
    return answer.result!;
  }

  /** With the same command as on the server. The password is only in a file, which is gone afterwards. */
  async makeStaff(email: string): Promise<{ email: string; password: string }> {
    const folder = await mkdtemp(path.join(tmpdir(), "journey-"));
    try {
      const out = path.join(folder, "staff.txt");
      await run("node", ["--import", "tsx", "scripts/make-staff.ts", email, "--out", out], { env: this.env });
      return { email, password: (await readFile(out, "utf8")).split("\n")[1]! };
    } finally {
      await rm(folder, { recursive: true });
    }
  }

  async close(): Promise<void> {
    const gone = () => this.server.exitCode !== null || this.server.signalCode !== null;
    if (!gone()) {
      const exit = once(this.server, "exit", { signal: AbortSignal.timeout(5_000) }).catch(() => this.server.kill("SIGKILL"));
      this.server.kill();
      await exit;
    }
    await this.sql.end();
    await admin((sql) => drop(sql, nameOf(this.env.DATABASE_URL!)));
  }
}

/** The return rules cover boxes shipped from 1 January 2027 on, so the clock starts after that: Tuesday 5 January, 10 in the morning in Milwaukee. */
const FIRST_DAY = new Date("2027-01-05T16:00:00Z");
export const startDay = () => new Date(Math.max(FIRST_DAY.getTime(), Date.now()));

export const test = base.extend<{ settings: Record<string, string>; realTime: boolean; site: Site; person: () => Promise<Page> }>({
  // Preview payments say yes to everything. They are refused beside any Stripe key, so every key in .env is switched off.
  settings: [{ PAYMENTS_MODE: "preview", STRIPE_SECRET_KEY: "", NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "", STRIPE_WEBHOOK_SECRET: "" }, { option: true }],
  realTime: [false, { option: true }],
  // Staff see an email in a frame without scripts, and Playwright's own clock script is refused there.
  allowErrors: [/^logged: Blocked script execution in 'about:srcdoc'/],
  site: async ({ settings, realTime }, use, info) => {
    const site = await Site.open(info.outputPath("server.log"), realTime ? new Date() : startDay(), settings);
    await use(site);
    await site.close();
  },
  baseURL: async ({ site }, use) => use(site.url),
  context: async ({ context, site }, use) => {
    await site.watch(context);
    await use(context);
  },
  /** Somebody else at another device, with the same size and rules as `page`. */
  person: async ({ browser, site, allowErrors }, use) => {
    const errors: string[] = [];
    const contexts: BrowserContext[] = [];
    await use(async () => {
      const context = await browser.newContext();
      contexts.push(context);
      collectErrors(context, errors);
      await site.watch(context);
      return context.newPage();
    });
    await Promise.all(contexts.map((context) => context.close()));
    expect(errors.filter((text) => !allowErrors.some((allowed) => allowed.test(text))), "errors in another browser").toEqual([]);
  },
});
export { expect };
