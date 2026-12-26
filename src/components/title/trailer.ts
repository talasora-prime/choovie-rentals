/** The video id of a YouTube address, or null for anything else. */
export function youtubeId(address: string | null): string | null {
  if (!address || !URL.canParse(address)) return null;
  const url = new URL(address);
  const host = url.hostname.replace(/^(www|m)\./, "");
  const id = host === "youtu.be" ? url.pathname.slice(1) : /^youtube(-nocookie)?\.com$/.test(host) ? (url.searchParams.get("v") ?? /^\/(?:embed|shorts|v)\/([^/]+)/.exec(url.pathname)?.[1]) : null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

const REVIEW_SITES: Record<string, string> = { "thetvdb.com": "TheTVDB", "imdb.com": "IMDb", "themoviedb.org": "TMDB", "rottentomatoes.com": "Rotten Tomatoes", "letterboxd.com": "Letterboxd", "metacritic.com": "Metacritic" };

/** The reviews link with the name of its site. Only https. */
export function reviewsLink(address: string | null): { href: string; site: string } | null {
  if (!address || !URL.canParse(address)) return null;
  const url = new URL(address);
  if (url.protocol !== "https:") return null;
  const host = url.hostname.replace(/^www\./, "");
  return { href: url.href, site: REVIEW_SITES[host] ?? host };
}
