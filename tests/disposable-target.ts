const DISPOSABLE_DATABASES: ReadonlySet<string> = new Set([
  "choovie_framework_test",
  "choovie_auth_test",
  "choovie_followup_cart",
  "choovie_followup_account",
]);

const BLOCKED_LOCAL_PORTS: ReadonlySet<string> = new Set(["5432", "55433", "55441", "55445"]);

const MISSING_DISPOSABLE_URL = "A disposable database URL is required.";
const UNPARSABLE_DISPOSABLE_URL = "The database URL could not be parsed.";
const UNDESIGNATED_DISPOSABLE_TARGET = "The database target is not an explicitly designated disposable database.";

export function requireDisposableTarget(url: string | undefined | null): string {
  if (typeof url !== "string" || url.trim() === "") {
    throw new Error(MISSING_DISPOSABLE_URL);
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(UNPARSABLE_DISPOSABLE_URL);
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error(UNDESIGNATED_DISPOSABLE_TARGET);
  }

  const database = databaseName(parsed);
  const designated = database !== undefined && (
    isExactCiService(parsed.hostname, parsed.port, database)
    || isLocalDisposable(parsed.hostname, parsed.port, database)
  );
  if (!designated) {
    throw new Error(UNDESIGNATED_DISPOSABLE_TARGET);
  }
  return url;
}

export async function openFrameworkDisposableTarget<T>(deps: {
  connect: (connectionString: string) => T | Promise<T>;
  migrate?: (client: T) => Promise<void> | void;
  deletePlans?: (client: T) => Promise<void> | void;
}): Promise<T> {
  const connectionString = requireDisposableTarget(process.env.FRAMEWORK_TEST_DATABASE_URL);
  const client = await deps.connect(connectionString);
  if (deps.migrate) await deps.migrate(client);
  if (deps.deletePlans) await deps.deletePlans(client);
  return client;
}

export async function migrateDisposableTarget<T>(
  url: string | undefined | null,
  deps: {
    connect: (connectionString: string) => T | Promise<T>;
    migrate: (client: T) => Promise<void> | void;
    close: (client: T) => Promise<void> | void;
  },
): Promise<void> {
  const connectionString = requireDisposableTarget(url);
  const client = await deps.connect(connectionString);
  try {
    await deps.migrate(client);
  } finally {
    await deps.close(client);
  }
}

export async function deleteDisposableTarget(
  url: string | undefined | null,
  deleteAll: () => Promise<void> | void,
): Promise<void> {
  requireDisposableTarget(url);
  await deleteAll();
}

function databaseName(parsed: URL): string | undefined {
  const path = parsed.pathname;
  if (!path.startsWith("/")) return undefined;
  const remainder = path.slice(1);
  if (remainder.length === 0 || remainder.includes("/")) return undefined;
  try {
    const decoded = decodeURIComponent(remainder);
    if (decoded.length === 0 || decoded.includes("/")) return undefined;
    return decoded;
  } catch {
    return undefined;
  }
}

function isExactCiService(host: string, port: string, database: string): boolean {
  return (host === "framework-postgres" && port === "55432" && database === "choovie_framework_test")
    || (host === "auth-postgres" && port === "55431" && database === "choovie_auth_test");
}

function isLocalDisposable(host: string, port: string, database: string): boolean {
  if (host !== "127.0.0.1" && host !== "localhost") return false;
  if (port.length === 0 || BLOCKED_LOCAL_PORTS.has(port)) return false;
  return DISPOSABLE_DATABASES.has(database);
}
