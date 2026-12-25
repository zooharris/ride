import { defineConfig, devices } from '@playwright/test';
import { MAP_STANDIN_ORIGIN } from './journeys/standinOrigin';

/**
 * The pictures in Help (25 Nov 2026): the app's own pages, opened as each version of the app, at a computer's, an
 * iPhone's and an iPad's size, light and dark, with a made-up rider. Run with `npm run help:shots` after anything a picture shows
 * has changed; the pictures are kept in public/help, and a test fails if Help asks for one that is not there.
 */
const chrome = process.env.CHROME_PATH ? { launchOptions: { executablePath: process.env.CHROME_PATH } } : {};
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';

const VERSIONS = [
  { name: 'computer', use: { viewport: { width: 1280, height: 800 } }, metadata: { app: 'mac', width: 1100 } },
  { name: 'iphone', use: { viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPHONE }, metadata: { app: 'ios', width: 600 } },
  { name: 'ipad', use: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 1.5, hasTouch: true, userAgent: IPAD }, metadata: { app: 'ios', width: 900 } },
];
/** Where the two copies of the site answer: SHOTS_PORT and SHOTS_MAP_PORT move them, when another run on this machine has the usual ones. */
const PORT = process.env.SHOTS_PORT ?? '4173', MAP_PORT = process.env.SHOTS_MAP_PORT ?? '4175';
const LOOKS = ['light', 'dark'] as const;

export default defineConfig({
  testDir: 'shots',
  timeout: 480_000,
  expect: { timeout: 15_000 },
  workers: Number(process.env.SHOTS_WORKERS) || 1,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}/ride/`, serviceWorkers: 'block', actionTimeout: 30_000, ...devices['Desktop Chrome'], ...chrome },
  // Each version in each look: the project's name is the end of the picture's name (today-iphone-light.webp).
  projects: VERSIONS.flatMap((v) => LOOKS.map((look) => ({ name: `${v.name}-${look}`, use: { ...devices['Desktop Chrome'], ...chrome, ...v.use, colorScheme: look }, metadata: v.metadata }))),
  // The journeys' made-up town, for the ride with a map (shots/more.spec.ts), and the copy of the site that asks it.
  globalSetup: './journeys/mapServer.ts',
  webServer: [
    { command: `npx vite preview --port ${PORT} --strictPort`, url: `http://localhost:${PORT}/ride/`, reuseExistingServer: true, timeout: 60_000 },
    { command: `npx vite build --outDir dist-journeys --emptyOutDir --logLevel warn && npx vite preview --outDir dist-journeys --port ${MAP_PORT} --strictPort`, env: { VITE_MAP_ORIGIN: MAP_STANDIN_ORIGIN }, url: `http://localhost:${MAP_PORT}/ride/`, reuseExistingServer: true, timeout: 240_000 },
  ],
});
