import { defineConfig, devices } from '@playwright/test';
import { MAP_STANDIN_ORIGIN } from './journeys/standinOrigin';

/**
 * Whole-journey tests (13 Nov 2026, item 16): the app used as a rider would, on the built site, with a stand-in for
 * Intervals.icu and no network beyond it. Run with `npm run journeys` (it builds its own copy of the site); the deploy runs them on
 * every build and publishes nothing when one fails.
 */
const chrome = process.env.CHROME_PATH ? { launchOptions: { executablePath: process.env.CHROME_PATH } } : {};
const sizes = {
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  tablet: { viewport: { width: 820, height: 1180 }, hasTouch: true },
  laptop: { viewport: { width: 1280, height: 800 } },
} as const;

export default defineConfig({
  testDir: 'journeys',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  // On the publishing machine a journey that fails is tried once more (25 Dec 2026): in the run of 24 Dec a page in Chrome stood
  // still for over a minute in a journey that then passed fourteen times of fourteen here. One that passes only on its second
  // try is listed as flaky at the end of the run: read that list, as it is not proof that nothing is wrong.
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'journeys-report' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4173/ride/',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome'],
    ...chrome,
  },
  // Four of the six size-and-light pairs: enough to catch a page wider than a phone, a dark-mode
  // problem and a laptop layout, without doubling the run.
  projects: [
    ...([['phone', 'dark'], ['tablet', 'light'], ['laptop', 'light'], ['laptop', 'dark']] as const).map(([size, scheme]) => ({
      name: `${size}-${scheme === 'light' ? 'day' : 'night'}`,
      use: { ...devices['Desktop Chrome'], ...chrome, ...sizes[size], colorScheme: scheme },
    })),
    // Apple's own engine (24 Nov 2026), which the iPhone and iPad app must use: the same journeys at an iPhone's and an
    // iPad's size. Where the engine is installed: the publishing machine, or anywhere with APPLE_ENGINE=1.
    ...(process.env.CI || process.env.APPLE_ENGINE ? ([['iphone', 'iPhone 15', 'dark'], ['ipad', 'iPad Pro 11', 'light']] as const).map(([name, device, scheme]) => ({
      name: `${name}-apple-engine`,
      // One more try for a journey that fails here: this engine now and then loses a race the journey itself sets up
      // (data written from the test, then the page reloaded at once). A journey that passes on its second try is listed as flaky.
      retries: 1,
      use: { ...devices[device], colorScheme: scheme, launchOptions: {} },
    })) : []),
  ],
  // The map stand-in's own server, for the whole run (journeys/mapServer.ts).
  globalSetup: './journeys/mapServer.ts',
  // The journeys' own copy of the site (10 Dec 2026): the same app, built into dist-journeys with its maps taken from the
  // map stand-in (VITE_MAP_ORIGIN). dist, which is published and put into the Mac and iPhone apps, is built without it
  // (npm run build), and checked for it (scripts/mapOrigin.mjs).
  webServer: {
    command: 'npx vite build --outDir dist-journeys --emptyOutDir --logLevel warn && npx vite preview --outDir dist-journeys --port 4173 --strictPort',
    env: { VITE_MAP_ORIGIN: MAP_STANDIN_ORIGIN },
    url: 'http://localhost:4173/ride/',
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
