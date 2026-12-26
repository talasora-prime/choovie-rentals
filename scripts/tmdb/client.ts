// Talks to TMDB: one request at a time per slot, polite spacing, retries, and a cache on disk so a stopped run goes on where it was.
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

type Env = Record<string, string | undefined>;
export type TmdbKey = { kind: "v3" | "v4"; value: string };

export class TmdbError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** TMDB_API_KEY (v3), TMDB_READ_TOKEN (v4), or a file named in TMDB_KEY_FILE that holds either one. */
export async function readTmdbKey(env: Env = process.env): Promise<TmdbKey> {
  if (env.TMDB_READ_TOKEN?.trim()) return { kind: "v4", value: env.TMDB_READ_TOKEN.trim() };
  if (env.TMDB_API_KEY?.trim()) return { kind: "v3", value: env.TMDB_API_KEY.trim() };
  if (!env.TMDB_KEY_FILE) throw new Error("No TMDB key. Set TMDB_API_KEY, TMDB_READ_TOKEN or TMDB_KEY_FILE.");
  const text = await readFile(env.TMDB_KEY_FILE, "utf8").catch(() => {
    throw new Error("The file in TMDB_KEY_FILE cannot be read.");
  });
  const value = (text.match(/eyJ[\w-]+\.[\w-]+\.[\w-]+/) ?? text.match(/\b[0-9a-f]{32}\b/i))?.[0];
  if (!value) throw new Error("The file in TMDB_KEY_FILE holds no TMDB key.");
  return { kind: value.startsWith("eyJ") ? "v4" : "v3", value };
}

/** The key only ever goes to TMDB, or to this machine in tests. */
export function apiBase(env: Env = process.env): string {
  const base = new URL(env.TMDB_API_BASE ?? "https://api.themoviedb.org/3");
  const local = ["127.0.0.1", "localhost"].includes(base.hostname);
  if (!local && base.origin !== "https://api.themoviedb.org") throw new Error("TMDB_API_BASE may only be TMDB or this machine.");
  return base.href.replace(/\/$/, "");
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function tmdbClient(options: { key: TmdbKey; base: string; cacheDir: string; refresh?: boolean; gapMs?: number; retryMs?: number }) {
  const { key, base, cacheDir, refresh = false, gapMs = 60, retryMs = 1500 } = options;
  let nextStart = 0;
  let requests = 0;

  async function request(route: string, params: Record<string, string>): Promise<unknown> {
    const query = new URLSearchParams({ language: "en-US", ...params, ...(key.kind === "v3" ? { api_key: key.value } : {}) });
    const headers: Record<string, string> = { Accept: "application/json", ...(key.kind === "v4" ? { Authorization: `Bearer ${key.value}` } : {}) };
    for (let attempt = 1; ; attempt += 1) {
      const start = Math.max(Date.now(), nextStart);
      nextStart = start + gapMs;
      await sleep(start - Date.now());
      requests += 1;
      // Errors name the route only: the full address can hold the key.
      const response = await fetch(`${base}${route}?${query}`, { headers, signal: AbortSignal.timeout(20_000) }).catch(() => null);
      if (response?.ok) return response.json();
      const status = response?.status ?? 0;
      if (status === 401 || status === 403) throw new TmdbError("TMDB refused the key.", status);
      if (status === 404) throw new TmdbError(`TMDB has nothing at ${route}`, status);
      if (attempt === 4) throw new TmdbError(`TMDB gave no answer for ${route} (${status || "no connection"})`, status);
      await sleep((Number(response?.headers.get("retry-after")) || 0) * 1000 || retryMs * attempt);
    }
  }

  return {
    get requests() {
      return requests;
    },
    /** One JSON answer. Searches and details are kept on disk; `refresh` asks again. */
    async get<T>(route: string, params: Record<string, string> = {}): Promise<T> {
      const name = `${route}?${new URLSearchParams(params)}`.replace(/[^a-z0-9]+/gi, "-").slice(1, 180);
      const file = path.join(cacheDir, `${name}.json`);
      if (!refresh) {
        const saved = await readFile(file, "utf8").then((text) => JSON.parse(text) as T).catch(() => null);
        if (saved) return saved;
      }
      const body = await request(route, params);
      await mkdir(cacheDir, { recursive: true });
      // Two titles with the same name ask the same thing at the same moment, so each writes its own part.
      const part = `${file}.${randomUUID()}.part`;
      await writeFile(part, JSON.stringify(body));
      await rename(part, file);
      return body as T;
    },
  };
}
export type TmdbClient = ReturnType<typeof tmdbClient>;
