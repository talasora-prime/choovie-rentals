// npm run e2e                                              builds, starts that build on its own port and tests it
// E2E_BASE_URL=https://choovie.talasoraprime.com npm run e2e   tests an address that is already running
// npm run e2e -- --project=chromium-phone smoke            one browser, one file
// E2E_NO_BUILD=1 uses the build in .next.
import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? 3290);
const outside = process.env.E2E_BASE_URL;
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true };
const desktop = { viewport: { width: 1440, height: 900 } };

export default defineConfig({
  testDir: "e2e",
  globalSetup: outside ? undefined : "./e2e/members.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI || outside ? 1 : 0,
  workers: outside ? 2 : process.env.CI ? 4 : 8,
  timeout: 30_000,
  reporter: process.env.CI ? [["github"], ["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: outside ?? `http://127.0.0.1:${port}`,
    trace: "retain-on-failure",
    timezoneId: "America/Chicago",
    contextOptions: { reducedMotion: "reduce" },
  },
  projects: [
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"], ...desktop } },
    { name: "firefox-desktop", use: { ...devices["Desktop Firefox"], ...desktop } },
    { name: "webkit-desktop", use: { ...devices["Desktop Safari"], ...desktop } },
    { name: "chromium-phone", use: { ...devices["Pixel 7"], ...phone } },
    { name: "firefox-phone", use: { ...devices["Desktop Firefox"], ...phone } }, // Firefox cannot act as a phone, only be as narrow
    { name: "webkit-phone", use: { ...devices["iPhone 15"], ...phone } },
  ],
  webServer: outside
    ? undefined
    : {
        command: `${process.env.E2E_NO_BUILD ? "" : "npm run build && "}exec sh e2e/server.sh`,
        url: `http://127.0.0.1:${port}/api/health`,
        timeout: 180_000,
        env: { PORT: String(port), APP_URL: `http://127.0.0.1:${port}`, AUTH_URL: `http://127.0.0.1:${port}`, AUTH_TRUST_HOST: "true", STYLEGUIDE: "1" },
      },
});
