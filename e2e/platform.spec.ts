// Headers, old addresses, health and caching. No browser needed, so one project is enough.
import { expect, test } from "@playwright/test";

test.beforeEach(({}, info) => test.skip(info.project.name !== "chromium-desktop", "the same in every browser"));

test("health answers with the database, search and the release, and nothing secret", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(Object.keys(body).sort()).toEqual(["commit", "database", "payments", "search", "status"]);
  expect(body.database).toBe("ok");
});

test("old addresses need one redirect at most", async ({ request }) => {
  const moves: [string, string][] = [
    ["/faq/", "/faq"], ["/movie-que/", "/movie-que"], ["/subscribe/", "/subscribe"], ["/20off/", "/20off"], ["/cart/", "/cart"],
    ["/my-account/", "/my-account"], ["/product-type/movies/", "/product-type/movies"], ["/product-type/tv-shows/", "/product-type/tv-shows"],
    ["/product-type/coming-soon/", "/product-type/coming-soon"], ["/privacy-policy/", "/privacy-policy"], ["/terms-and-conditions/", "/terms-and-conditions"],
    ["/shop/", "/product-type/movies"], ["/shop/page/2/", "/product-type/movies?page=2"], ["/product/any-title/?add-to-cart=123", "/product/any-title"],
  ];
  for (const [from, to] of moves) {
    const response = await request.get(from, { maxRedirects: 0 });
    expect(response.status(), from).toBe(308);
    const there = new URL(response.headers().location!, "http://x");
    expect(there.pathname + there.search, from).toBe(to);
  }
});

test("redirects behind the proxy stay on the public address", async ({ request, baseURL }) => {
  const outside = Boolean(process.env.E2E_BASE_URL);
  const site = outside ? new URL(baseURL!).origin : "https://choovie.talasoraprime.com";
  // What Caddy sends. Against a live address the real proxy does this.
  const headers = outside ? undefined : { host: "choovie.talasoraprime.com", "x-forwarded-host": "choovie.talasoraprime.com", "x-forwarded-proto": "https" };
  for (const path of ["/faq/", "/shop/", "/cart", "/checkout", "/my-account/orders", "/api/auth/signin"]) {
    const response = await request.get(path, { headers, maxRedirects: 0 });
    expect(response.status(), path).toBeGreaterThanOrEqual(300);
    // A plain path, or our own full address. Never http, localhost or 0.0.0.0.
    expect(response.headers().location, path).toMatch(new RegExp(`^(/(?!/)|${site.replaceAll(".", "\\.")}/)`));
  }
});

test("security headers and robots", async ({ request }) => {
  const [first, second] = await Promise.all([request.get("/"), request.get("/")]);
  const headers = first.headers();
  const policy = headers["content-security-policy"]!;
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).toContain("object-src 'none'");
  expect(policy.match(/script-src [^;]*/)![0]).not.toContain("unsafe-inline");
  expect(policy).not.toBe(second.headers()["content-security-policy"]); // a new nonce each time
  expect(headers).toMatchObject({ "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "strict-origin-when-cross-origin" });
  expect(headers["strict-transport-security"]).toContain("max-age=31536000");
  expect(headers["x-powered-by"]).toBeUndefined();
  // Only the real shop may be found by search engines. The preview must not.
  if (process.env.SITE_INDEXABLE !== "1") expect(headers["x-robots-tag"]).toContain("noindex");
});

test("hashed files are kept for a year and pages are not", async ({ request }) => {
  const page = await request.get("/product-type/movies");
  expect(page.headers()["cache-control"]).toMatch(/private, no-cache/); // The browser may keep it for Back: e2e/cache.spec.ts.
  const html = await page.text();
  for (const pattern of [/\/_next\/static\/[^"\\ ]+\.js/, /\/media\/p\/[^"\\ ]+\.(?:webp|avif)/]) {
    const file = html.match(pattern)?.[0];
    if (!file) { expect(String(pattern)).toContain("media"); continue; }
    const response = await request.get(file);
    expect(response.status(), file).toBe(200);
    expect(response.headers()["cache-control"], file).toContain("max-age=31536000");
  }
});

test("Stripe can reach the webhook without a login, and a false signature is refused", async ({ request }) => {
  const response = await request.post("/api/account/stripe/webhook", { data: "{}", maxRedirects: 0 });
  expect([400, 503]).toContain(response.status()); // 503 while no webhook secret is set
});

test("jobs cannot be started from outside", async ({ request }) => {
  for (const job of ["daily", "emails"]) {
    expect((await request.post(`/api/jobs/${job}`)).status()).toBe(404);
    expect((await request.post(`/api/jobs/${job}`, { headers: { authorization: "Bearer wrong" } })).status()).toBe(404);
  }
});

test("every page reaches the visitor as we sent it, and compressed", async ({ request }) => {
  for (const [path, status] of [["/", 200], ["/faq", 200], ["/my-account", 200], ["/no-such-page", 404]] as const) {
    const response = await request.get(path, { headers: { "accept-encoding": "gzip, br, zstd" } });
    expect(response.status(), path).toBe(status);
    const headers = response.headers();
    expect(headers["cache-control"], path).toMatch(path === "/my-account" || status === 404 ? /private.*no-store.*no-transform/ : /private.*no-cache.*no-transform/);
    expect(headers["content-encoding"], path).toMatch(/gzip|br|zstd/);
    // Cloudflare adds these when it may change a page.
    expect(await response.text(), path).not.toContain("/cdn-cgi/");
  }
  expect((await request.get("/api/health")).headers()["cache-control"]).toBe("no-store");
});
