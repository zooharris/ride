import { defineConfig, devices } from '@playwright/test';

/**
 * The before-and-after pictures (beforeafter/screens.spec.ts), run by tools/pictures.mjs: a Mac window, an iPad and an
 * iPhone, each in light and in dark. In Chrome everywhere; with APPLE_ENGINE=1, on a machine that has it, the iPad and
 * iPhone pictures are drawn by Apple's own engine, as the iPad and iPhone apps are.
 */
const apple = !!process.env.APPLE_ENGINE;
const chrome = process.env.CHROME_PATH ? { launchOptions: { executablePath: process.env.CHROME_PATH } } : {};
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const SIZES = {
  mac: { ...devices['Desktop Chrome'], ...chrome, viewport: { width: 1280, height: 800 } },
  ipad: { ...(apple ? devices['iPad Pro 11'] : { ...devices['Desktop Chrome'], ...chrome }), viewport: { width: 820, height: 1180 }, deviceScaleFactor: 1, hasTouch: true, userAgent: IPAD },
  iphone: { ...(apple ? devices['iPhone 15'] : { ...devices['Desktop Chrome'], ...chrome }), viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPHONE },
};
const port = Number(process.env.PICTURES_PORT ?? 4183);

export default defineConfig({
  testDir: 'beforeafter',
  timeout: 1_800_000,
  expect: { timeout: 20_000 },
  fullyParallel: true,
  workers: Number(process.env.PICTURES_WORKERS ?? 2),
  retries: 0,
  reporter: 'list',
  outputDir: 'test-results/pictures',
  use: { screenshot: 'only-on-failure', baseURL: `http://localhost:${port}/ride/`, serviceWorkers: 'block', actionTimeout: 25_000, navigationTimeout: 25_000, timezoneId: 'UTC', locale: 'en-US' },
  projects: (['mac', 'ipad', 'iphone'] as const).flatMap((size) => (['light', 'dark'] as const).map((light) => ({
    name: `${size}-${light}`, use: { ...SIZES[size], colorScheme: light, timezoneId: 'UTC', locale: 'en-US' }, metadata: { app: size === 'mac' ? 'mac' : 'ios', size },
  }))),
  globalSetup: './journeys/mapServer.ts',
});
