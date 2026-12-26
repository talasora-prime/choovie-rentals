import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { repoImage, type SourceTitle } from "../../scripts/catalog-source";
import { apiBase, readTmdbKey, tmdbClient } from "../../scripts/tmdb/client";
import { choosePoster, genreNames, mergeEntry, officialTrailers, slugOf, usMovieRating } from "../../scripts/tmdb/facts";
import { pickMatch, type Candidate } from "../../scripts/tmdb/match";
import { starterDiscs } from "../../scripts/tmdb/starter";

const film = (id: number, year: number | null, ...names: string[]): Candidate => ({ id, year, names });
const wish = (name: string, year: number, more = {}) => ({ kind: "movie" as const, name, year, ...more });

describe("matching a wish with TMDB", () => {
  test("takes the exact name and year, not the first hit", () => {
    assert.deepEqual(pickMatch(wish("Dune", 1984), [film(438631, 2021, "Dune"), film(841, 1984, "Dune")]), { id: 841 });
  });
  test("ignores case, accents, punctuation and '&'", () => {
    assert.deepEqual(pickMatch(wish("Amelie", 2001), [film(194, 2001, "Le Fabuleux Destin", "Amélie")]), { id: 194 });
    assert.deepEqual(pickMatch(wish("Lilo and Stitch", 2002), [film(11544, 2002, "Lilo & Stitch")]), { id: 11544 });
  });
  test("refuses another name, even when it is close", () => {
    const found = pickMatch(wish("Alien", 1986), [film(679, 1986, "Aliens")]);
    assert.ok("refused" in found && found.refused.includes("name differs"));
  });
  test("one year apart is accepted with a note, and an exact year wins", () => {
    assert.deepEqual(pickMatch(wish("Casablanca", 1942), [film(289, 1943, "Casablanca")]), { id: 289, note: "TMDB says 1943, list says 1942" });
    assert.deepEqual(pickMatch(wish("Heat", 1995), [film(1, 1996, "Heat"), film(949, 1995, "Heat")]), { id: 949 });
  });
  test("two years apart, no year, or nothing found is refused", () => {
    for (const candidates of [[film(1, 1983, "The Evil Dead")], [film(1, null, "The Evil Dead")], []]) assert.ok("refused" in pickMatch(wish("The Evil Dead", 1981), candidates));
  });
  test("tmdbYear must match exactly", () => {
    const item = wish("The Evil Dead", 1981, { tmdbYear: 1983 });
    assert.deepEqual(pickMatch(item, [film(764, 1983, "The Evil Dead")]), { id: 764 });
    assert.ok("refused" in pickMatch(item, [film(764, 1982, "The Evil Dead")]));
  });
  test("two that fit are refused until the list names one, and a wrong id does not slip through", () => {
    const both = [film(1, 2005, "Crash"), film(2, 2005, "Crash")];
    assert.ok("refused" in pickMatch(wish("Crash", 2005), both));
    assert.deepEqual(pickMatch(wish("Crash", 2005, { tmdbId: 2 }), both), { id: 2 });
    assert.ok("refused" in pickMatch(wish("Crash", 2005, { tmdbId: 9 }), [film(9, 2005, "Cars")]));
  });
});

describe("facts from TMDB", () => {
  test("the cinema rating of the US wins", () => {
    const release_dates = { results: [
      { iso_3166_1: "GB", release_dates: [{ certification: "15", type: 3 }] },
      { iso_3166_1: "US", release_dates: [{ certification: "NR", type: 5 }, { certification: "", type: 1 }, { certification: "PG-13", type: 3 }] },
    ] };
    assert.equal(usMovieRating({ id: 1, title: "x", release_dates }), "PG-13");
    assert.equal(usMovieRating({ id: 1, title: "x", release_dates: { results: [release_dates.results[0]!] } }), null);
  });
  test("only official English YouTube trailers", () => {
    const video = { site: "YouTube", type: "Trailer", official: true, iso_639_1: "en", name: "Trailer", key: "aaaaaaaaaaa" };
    const results = [{ ...video, official: false }, { ...video, site: "Vimeo" }, { ...video, type: "Teaser" }, { ...video, iso_639_1: "de" }, { ...video, key: "bad key" }, { ...video, key: "bbbbbbbbbbb" }, { ...video, key: "ccccccccccc", name: "Official Trailer" }];
    assert.deepEqual(officialTrailers({ results }), ["https://www.youtube.com/watch?v=ccccccccccc", "https://www.youtube.com/watch?v=bbbbbbbbbbb"]);
  });
  test("an English poster, then one without text, and a foreign one only with a warning", () => {
    const image = (file_path: string, iso_639_1: string | null, vote_average = 5) => ({ file_path, iso_639_1, vote_average, width: 2000 });
    assert.deepEqual(choosePoster({ poster_path: "/fr.jpg", images: { posters: [image("/fr.jpg", "fr", 9), image("/none.jpg", null, 8), image("/en.jpg", "en")] } }), { path: "/en.jpg", foreign: false });
    assert.deepEqual(choosePoster({ poster_path: "/fr.jpg", images: { posters: [image("/fr.jpg", "fr"), image("/none.jpg", null)] } }), { path: "/none.jpg", foreign: false });
    assert.deepEqual(choosePoster({ poster_path: "/fr.jpg", images: { posters: [] } }), { path: "/fr.jpg", foreign: true });
  });
  test("TV genres get the film names", () => assert.deepEqual(genreNames([{ name: "Sci-Fi & Fantasy" }, { name: "Drama" }]), ["Science Fiction", "Fantasy", "Drama"]));
  test("addresses", () => assert.deepEqual(["Amélie", "Lilo & Stitch", "Ocean's Eleven", "M*A*S*H"].map(slugOf), ["amelie", "lilo-and-stitch", "oceans-eleven", "mash"]));
  test("starter discs are always marked as preview data", () => {
    for (const year of [1950, 1990, 2020]) for (const disc of starterDiscs({ kind: "movie", year })) assert.equal(disc.previewData, true);
  });
  test("a picture name from outside can never leave the folder", () => {
    assert.equal(repoImage("poster", "/abc123.jpg"), "data/posters/tmdb/abc123.avif");
    for (const bad of ["/../../x.jpg", "abc.jpg", "/a.svg"]) assert.throws(() => repoImage("poster", bad));
  });
  test("hand-checked facts stay, gaps are filled, differences are reported", () => {
    const fresh = { slug: "made", name: "Made", kind: "movie", year: 2001, rating: "R", runtimeMinutes: 94, genres: ["Comedy"], director: "Jon Favreau", cast: ["Vince Vaughn"], formats: [], synopsis: "TMDB text", poster: { tmdb: "/new.jpg" }, source: "tmdb" } as SourceTitle;
    const ours = { ...fresh, rating: "PG", synopsis: null, cast: [], poster: { file: "old.webp" }, source: "repo" } as SourceTitle;
    const { entry, differs } = mergeEntry(ours, fresh);
    assert.deepEqual([entry.rating, entry.synopsis, entry.cast, entry.poster, entry.source], ["PG", "TMDB text", ["Vince Vaughn"], { tmdb: "/new.jpg" }, "repo"]);
    assert.deepEqual(differs, ["rating PG, TMDB R"]);
    assert.equal(mergeEntry({ ...fresh, rating: "PG" }, fresh).entry.rating, "R", "entries from TMDB are written anew");
  });
});

describe("the key", () => {
  test("is found in the environment or in a file", async () => {
    const folder = await mkdtemp(path.join(tmpdir(), "choovie-key-"));
    const file = path.join(folder, "key.txt");
    await writeFile(file, `API key\n${"0af1".repeat(8)}\n`);
    assert.deepEqual(await readTmdbKey({ TMDB_KEY_FILE: file }), { kind: "v3", value: "0af1".repeat(8) });
    await writeFile(file, "read token: eyJhbGci.eyJzdWIi.sig-1\n");
    assert.equal((await readTmdbKey({ TMDB_KEY_FILE: file })).kind, "v4");
    assert.equal((await readTmdbKey({ TMDB_API_KEY: " abc " })).value, "abc");
    await assert.rejects(readTmdbKey({}), /No TMDB key/);
    await rm(folder, { recursive: true });
  });
  test("only goes to TMDB or this machine", () => {
    assert.equal(apiBase({}), "https://api.themoviedb.org/3");
    for (const other of ["https://example.com/3", "http://api.themoviedb.org/3", "https://api.themoviedb.org.example.com/3"]) assert.throws(() => apiBase({ TMDB_API_BASE: other }));
  });
});

// The importer as a real process against a small TMDB on this machine. Answers have the shape TMDB sends.
const KEY = "f00dfeed".repeat(4);
const MOVIE = {
  id: 1091, title: "The Thing", original_title: "The Thing", release_date: "1982-06-25", runtime: 109, imdb_id: "tt0084787", overview: "A shape-shifting alien.", tagline: "Man is the warmest place to hide.", vote_count: 7000,
  genres: [{ id: 27, name: "Horror" }], poster_path: "/thing.jpg", backdrop_path: "/ice.jpg",
  credits: { cast: [{ name: "Wilford Brimley", order: 1 }, { name: "Kurt Russell", order: 0 }], crew: [{ name: "John Carpenter", job: "Director" }, { name: "Dean Cundey", job: "Director of Photography" }] },
  release_dates: { results: [{ iso_3166_1: "US", release_dates: [{ certification: "R", type: 3 }] }] },
  videos: { results: ["deadtrailer", "goodtrailer"].map((key, index) => ({ site: "YouTube", type: "Trailer", official: true, iso_639_1: "en", key, name: "Official Trailer", published_at: `201${index}` })) },
  images: { posters: [{ file_path: "/thing.jpg", iso_639_1: "en", width: 2000 }], backdrops: [{ file_path: "/ice.jpg", iso_639_1: null, width: 3840 }] },
};
const SHOW = { id: 60059, name: "Better Call Saul", first_air_date: "2015-02-08", genres: [{ name: "Drama" }], overview: "A lawyer.", poster_path: "/saul.jpg", content_ratings: { results: [{ iso_3166_1: "US", rating: "TV-MA" }] }, external_ids: { imdb_id: "tt3032476", tvdb_id: 273181 }, images: { posters: [{ file_path: "/saul.jpg", iso_639_1: "en", width: 2000 }] } };
const SEASON = { season_number: 2, air_date: "2016-02-15", overview: "Jimmy takes a job.", episodes: Array(10).fill({}), poster_path: "/saul2.jpg", images: { posters: [{ file_path: "/saul2.jpg", iso_639_1: "en", width: 2000 }] }, credits: { cast: [{ name: "Bob Odenkirk", order: 0 }] } };
const WISHES = [wish("The Thing", 1982), { kind: "show", name: "Better Call Saul", year: 2015, season: 2 }, wish("The Thing", 1951)];

describe("npm run catalog:tmdb", () => {
  let folder = "";
  let requests: string[] = [];
  let answer: (route: string) => { status: number; body?: unknown } = () => ({ status: 500 });
  const server = createServer((request, response) => {
    const url = new URL(request.url!, "http://local");
    requests.push(url.pathname);
    const { status, body } = url.pathname === "/oembed" ? { status: url.searchParams.get("url")!.includes("deadtrailer") ? 404 : 200, body: {} } : url.searchParams.get("api_key") === KEY ? answer(url.pathname) : { status: 401 };
    response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body ?? { status_message: `key ${KEY}` }));
  });
  const good = (route: string) => {
    const body = { "/search/movie": { results: [MOVIE, { ...MOVIE, id: 60935, release_date: "2011-10-12" }] }, "/movie/1091": MOVIE, "/search/tv": { results: [SHOW] }, "/tv/60059": SHOW, "/tv/60059/season/2": SEASON }[route];
    return body ? { status: 200, body } : { status: 404 };
  };
  const read = async () => JSON.parse(await readFile(path.join(folder, "titles.json"), "utf8")) as SourceTitle[];
  const run = (key = KEY) =>
    new Promise<{ code: number; output: string }>((resolve) => {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const env = { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "test" as const, CATALOG_DIR: folder, MEDIA_DIR: folder, TMDB_API_KEY: key, TMDB_API_BASE: base, YOUTUBE_OEMBED: `${base}/oembed`, TMDB_RETRY_MS: "1" };
      execFile(process.execPath, ["--import", "tsx", "scripts/import-tmdb.ts"], { env }, (error, stdout, stderr) => resolve({ code: Number(error?.code ?? 0), output: stdout + stderr }));
    });

  before(() => new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve)));
  after(() => void server.close());
  beforeEach(async () => {
    if (folder) await rm(folder, { recursive: true });
    folder = await mkdtemp(path.join(tmpdir(), "choovie-tmdb-"));
    requests = [];
    answer = good;
    await writeFile(path.join(folder, "wishlist.json"), JSON.stringify(WISHES));
  });
  after(() => rm(folder, { recursive: true }));

  test("writes facts, splits a season into discs, refuses the wrong year, and a second run changes nothing", async () => {
    const first = await run();
    assert.equal(first.code, 0, first.output);
    assert.match(first.output, /Refused \(1\):\s+The Thing \(1951\): year differs/);
    assert.ok(!first.output.includes(KEY), "the key is never printed");
    const [thing, ...discs] = await read();
    assert.deepEqual(
      [thing!.slug, thing!.year, thing!.rating, thing!.runtimeMinutes, thing!.director, thing!.cast, thing!.imdbId, thing!.poster, thing!.backdrop, thing!.trailerUrl],
      ["the-thing", 1982, "R", 109, "John Carpenter", ["Kurt Russell", "Wilford Brimley"], "tt0084787", { tmdb: "/thing.jpg" }, { tmdb: "/ice.jpg" }, "https://www.youtube.com/watch?v=goodtrailer"],
    );
    assert.deepEqual(discs.map((item) => [item.slug, item.discNumber]), [1, 2, 3].map((disc) => [`better-call-saul-s2-d${disc}`, disc]));
    assert.deepEqual([discs[0]!.year, discs[0]!.rating, discs[0]!.poster, discs[0]!.tvdbId, discs[0]!.formats[0]!.previewData], [2016, "TV-MA", { tmdb: "/saul2.jpg" }, 273181, true]);

    const file = await readFile(path.join(folder, "titles.json"), "utf8");
    requests = [];
    assert.equal((await run()).code, 0);
    assert.equal(await readFile(path.join(folder, "titles.json"), "utf8"), file);
    assert.deepEqual(requests, [], "everything came from the disk");
  });

  test("keeps present addresses and entries that are not on the list", async () => {
    const ours = { slug: "my-thing", name: "The Thing", kind: "movie", year: 1982, tmdbId: 1091, rating: "R", runtimeMinutes: 108, genres: ["Horror"], director: null, cast: [], formats: [{ format: "DVD" }], synopsis: "Ours" };
    await writeFile(path.join(folder, "titles.json"), JSON.stringify([{ ...ours, slug: "double-feature", name: "Two Films", tmdbId: undefined }, ours]));
    await writeFile(path.join(folder, "wishlist.json"), JSON.stringify([{ ...WISHES[0], slug: "my-thing" }]));
    assert.equal((await run()).code, 0);
    const [other, thing, ...rest] = await read();
    assert.equal(rest.length, 0);
    assert.equal(other!.slug, "double-feature");
    assert.deepEqual([thing!.slug, thing!.synopsis, thing!.formats, thing!.director], ["my-thing", "Ours", [{ format: "DVD" }], "John Carpenter"]);
  });

  test("goes on after a server error: what failed is named, and the next run asks only for the rest", async () => {
    answer = (route) => (route.startsWith("/tv/") ? { status: 503 } : good(route));
    const broken = await run();
    assert.equal(broken.code, 1);
    assert.match(broken.output, /Not loaded, run again \(1\):\s+Better Call Saul/);
    assert.equal((await read()).length, 1);
    answer = good;
    requests = [];
    assert.equal((await run()).code, 0);
    assert.equal((await read()).length, 4);
    assert.ok(requests.every((route) => route.startsWith("/tv/")), requests.join());
  });

  test("the same question many times at once: every caller gets the answer", async () => {
    const client = tmdbClient({ key: { kind: "v3", value: KEY }, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, cacheDir: path.join(folder, "same"), gapMs: 0 });
    const answers = await Promise.all(Array.from({ length: 40 }, () => client.get<{ results: unknown[] }>("/search/movie", { query: "The Thing" })));
    assert.ok(answers.every((item) => item.results.length === 2));
  });

  test("a refused key stops the run, writes nothing and is not printed", async () => {
    const wrong = "0badc0de".repeat(4);
    const { code, output } = await run(wrong);
    assert.equal(code, 1);
    assert.match(output, /TMDB refused the key/);
    assert.ok(!output.includes(wrong) && !output.includes("Bearer"));
    await assert.rejects(read());
  });
});
