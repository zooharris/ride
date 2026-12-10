import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { go, looksRight, setUp, type Session } from './rider';
import { mapServiceGone, serverLedger, tilesServed, useMapStandIn } from './mapStandin';
import { MAP_STANDIN_ORIGIN } from './standinOrigin';
import { randomUUID } from 'node:crypto';

/**
 * The maps (9 Dec 2026): every map is drawn from OpenFreeMap's tiles. Here the journeys' own build of the site asks the
 * map stand-in in OpenFreeMap's place (a made-up town, journeys/mapStandin.ts, with its own server on this machine,
 * journeys/mapServer.ts, which the map engine's workers reach on every browser engine), and nothing asks OpenStreetMap's
 * own tile servers for anything. A calendar's small map
 * pictures are drawn once and kept: opened again, with the map service gone, they come from this device. A map that
 * cannot be reached shows the ride's line on a plain ground, with a sentence, and holds nothing else up.
 *
 * A browser engine that cannot draw maps at all (no WebGL; Playwright's Apple engine on a Linux machine may be one, 10
 * Dec 2026) is asked what it can do at the start of each map journey, and says so in the journey's output. There, the
 * journeys check what such a device shows: the ride's line drawn by the page, the sentence, nothing held up and nothing
 * asked of any map service. Where the engine can draw, the full checks run. "A device that cannot draw maps" runs the
 * same checks everywhere, with WebGL taken away.
 */

const ready = (page: Page) => page.locator('.route-thumb[data-map-picture="ready"]');
const lines = (page: Page) => page.locator('.route-thumb[data-map-picture="line"]');
const counts = (page: Page) => page.evaluate(() => ({ ...(window as unknown as { __antogoMapPictures: { drawn: number; kept: number; failed: number; why?: string } }).__antogoMapPictures }));

/** WebGL taken away, as on a device without it: every request for a WebGL drawing surface is refused. */
const NO_WEBGL = () => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
    return /webgl/i.test(kind) ? null : (get as (...a: unknown[]) => unknown).call(this, kind, ...rest);
  } as typeof get;
};

interface Engine { webgl2: boolean; webgl: boolean; workers: string; ua: string; reached: boolean }

/** A worker started in the page fetches the stand-in server's probe address; the server says whether it came. */
async function workerFetch(page: Page): Promise<{ answer: string; reached: boolean }> {
  const token = `probe-${randomUUID().slice(0, 8)}`;
  const answer = await page.evaluate(async (url) => new Promise<string>((done) => {
    try {
      const w = new Worker(URL.createObjectURL(new Blob([`fetch('${url}').then((r) => r.text()).then((t) => postMessage('answered: ' + t), (e) => postMessage('failed: ' + e))`], { type: 'text/javascript' })));
      w.onmessage = (m) => { done(String(m.data)); w.terminate(); };
      setTimeout(() => done('no answer in 5 s'), 5000);
    } catch (x) { done(`no worker: ${x}`); }
  }), `${MAP_STANDIN_ORIGIN}/__probe/${token}`);
  return { answer, reached: (await serverLedger(token)).probes > 0 };
}

/**
 * What this browser engine can do for the maps, asked of it directly, and said in the journey's output: whether it gives
 * a WebGL 2 or WebGL drawing surface with what the map engine asks for (depth and stencil), and whether a request made
 * from a worker in the app's page (where the map engine fetches its tiles) reaches the stand-in's server. The same
 * worker request is also tried from a page with no routes at all, so a difference made by the journeys' routing shows.
 * `needWorkers`: the journey fails here if a worker's request cannot reach the stand-in (it would check nothing).
 */
async function engineHere(page: Page, info: TestInfo, needWorkers: boolean): Promise<Engine> {
  const e = await page.evaluate(() => {
    const ask = (kind: string) => {
      try {
        const c = document.createElement('canvas');
        const g = c.getContext(kind, { alpha: true, depth: true, stencil: true, premultipliedAlpha: true }) as WebGLRenderingContext | null;
        g?.getExtension('WEBGL_lose_context')?.loseContext();
        return !!g;
      } catch { return false; }
    };
    return { webgl2: ask('webgl2'), webgl: ask('webgl'), ua: navigator.userAgent };
  });
  const inApp = await workerFetch(page);
  let plain = 'not tried';
  const browser = page.context().browser();
  if (browser) {
    const bare = await browser.newContext();
    try { const p = await bare.newPage(); await p.goto(`${MAP_STANDIN_ORIGIN}/__blank`); const w = await workerFetch(p); plain = `${w.answer}, ${w.reached ? 'reached' : 'did not reach'} it`; }
    catch (x) { plain = `could not be tried: ${String(x).slice(0, 80)}`; } finally { await bare.close(); }
  }
  const out: Engine = { ...e, reached: inApp.reached, workers: `${inApp.answer} (${inApp.reached ? 'reached' : 'did not reach'} the stand-in's server)` };
  const said = `${info.project.name}: WebGL 2 ${out.webgl2 ? 'yes' : 'no'}, WebGL ${out.webgl ? 'yes' : 'no'}; a worker's request to the stand-in's server (${MAP_STANDIN_ORIGIN}) from the app's page: ${out.workers}; from a page with no routes: ${plain}; ${out.ua}`;
  info.annotations.push({ type: 'map engine', description: said });
  console.log(`[map engine] ${said}`);
  if (needWorkers) expect(out.reached, `a worker's request reaches the stand-in: ${said}`).toBe(true);
  return out;
}
const canDraw = (e: Engine) => e.webgl2 || e.webgl;

/** What the page showed, for a failure's message: the pictures' counts and the last reason one was not drawn, the map's
 *  state, what the stand-in served, and any errors on the page. */
async function whatShowed(page: Page, s: Session, e?: Engine): Promise<string> {
  const c = await counts(page).catch(() => null);
  const state = await page.locator('.route-map').first().getAttribute('data-map-state', { timeout: 500 }).catch(() => null);
  const m = s.ledger.maps;
  return [
    e ? `engine: WebGL 2 ${e.webgl2}, WebGL ${e.webgl}, worker ${e.workers}` : '',
    `pictures: ${await ready(page).count()} ready, ${await lines(page).count()} line only; drawn ${c?.drawn}, kept ${c?.kept}, failed ${c?.failed}${c?.why ? `; last reason: ${c.why}` : ''}`,
    state ? `activity map: ${state}` : '',
    m ? `stand-in's server: ${JSON.stringify(await serverLedger(m.token).catch(() => '?'))}; requests off this machine: ${m.outside.length ? m.outside.slice(0, 5).join(' ') : 'none'}` : '',
    s.problems.length ? `errors: ${s.problems.slice(0, 5).join(' | ')}` : '',
  ].filter(Boolean).join('\n');
}
async function explained<T>(page: Page, s: Session, e: Engine | undefined, step: () => Promise<T>): Promise<T> {
  try { return await step(); } catch (err) {
    const why = await whatShowed(page, s, e).catch(() => '');
    if (err instanceof Error) err.message = `${err.message}\n\nWhat the page showed:\n${why}`;
    throw err;
  }
}

/**
 * A device that cannot draw maps: each small picture is the ride's line on a plain ground, never drawn as a map; the
 * activity's map is the line drawn by the page with its start and finish, and one sentence; the rest of the page is
 * there; and nothing at all is asked of the map service.
 */
async function cannotDrawHere(page: Page, s: Session, info: TestInfo): Promise<void> {
  await busyMonth(page);
  await expect.poll(async () => lines(page).count(), { timeout: 30_000 }).toBeGreaterThan(8);
  // Given time to go wrong: still none drawn.
  await page.waitForTimeout(1500);
  expect(await ready(page).count()).toBe(0);
  for (const t of (await lines(page).all()).slice(0, 6)) expect(await t.locator('polyline').count()).toBe(2);
  expect((await counts(page)).drawn).toBe(0);
  await looksRight(s, info, 'the calendar on a device that cannot draw maps');
  await openRide(page, /Long ride/);
  const map = page.locator('.route-map');
  await expect(map).toHaveAttribute('data-map-state', 'none');
  await expect(map.locator('.map-note')).toHaveText('This device cannot draw maps. Your ride is drawn on its own.');
  await expect(map.locator('svg polyline')).toHaveCount(2);
  await expect(map.locator('svg circle')).toHaveCount(2);
  await expect(page.locator('.rec-charts svg').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Numbers' })).toBeVisible();
  // The point that follows the chart's pointer shows on the line.
  if (!info.project.use.hasTouch) {
    const chart = page.locator('.rec-charts svg[aria-label$=" chart"]').first();
    const box = (await chart.boundingBox())!;
    await chart.hover({ position: { x: box.width * 0.4, y: box.height / 2 } });
    await expect(map.locator('svg circle')).toHaveCount(3);
  }
  await looksRight(s, info, 'an activity on a device that cannot draw maps');
  const served = await serverLedger(s.ledger.maps!.token);
  expect(served.described + served.tiles + served.glyphs, 'requests to the map service').toBe(0);
  expect(s.ledger.maps!.old, 'requests to the old map servers').toEqual([]);
  expect(s.problems).toEqual([]);
}
/** Said in the output where an engine cannot draw maps, so nobody takes the run for a check of the drawn map. */
const notProven = (info: TestInfo) => {
  const said = `${info.project.name}: this engine cannot draw maps on this machine (no WebGL). What a device without maps shows was checked; the drawn map itself is not checked here and must be seen on a real device.`;
  info.annotations.push({ type: 'not checked here', description: said });
  console.log(`[maps] ${said}`);
};

/** The month before this one: every week of it has rides. */
async function busyMonth(page: Page): Promise<void> {
  await go(page, '#/calendar');
  await page.getByRole('button', { name: 'Previous month' }).click();
}

async function openRide(page: Page, name: RegExp): Promise<void> {
  await go(page, '#/rides');
  await page.locator('a[href*="#/rides/"]').filter({ hasText: name }).first().click();
  await expect(page.getByRole('heading', { name: 'The recording' })).toBeVisible({ timeout: 20_000 });
  await page.locator('.rec-map').scrollIntoViewIfNeeded();
}
/**
 * The journey goes on in a page with no routes at all (10 Dec 2026). In Playwright's Apple engine, once a page has any
 * route, a request from one of its workers gets no answer, and the map engine fetches its tiles in its workers. So the
 * rider is set up as usual, with the Intervals.icu stand-in answering through routes; then, while it still answers, the
 * month's ride pictures and the long ride's recording are fetched and kept on this device; Intervals.icu is disconnected
 * in Settings, as a rider can, so the app asks nothing off this machine; every route is taken away; and the page is opened
 * again with its own map service on the stand-in's server. From then on nothing is routed: what the page asks off this
 * machine is only listened to (and must be nothing), and the server counts what the maps fetched. The same on every engine.
 */
async function routeFree(page: Page, s: Session, info: TestInfo): Promise<Engine> {
  await busyMonth(page);
  await expect.poll(async () => lines(page).count(), { timeout: 60_000 }).toBeGreaterThan(8);
  await go(page, '#/rides');
  await expect.poll(async () => lines(page).count(), { timeout: 60_000 }).toBeGreaterThan(3);
  await openRide(page, /Long ride/);
  await expect(page.locator('.rec-charts svg').first()).toBeVisible({ timeout: 20_000 });
  await go(page, '#/settings');
  const fold = page.getByRole('button', { name: /^Connections/ });
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await page.locator('.ask .ask-btns .btn.primary').click();
  await expect(page.locator('.field:has(> label:text-is("Athlete ID")) input')).toHaveValue('');
  await useMapStandIn(page, s.ledger.maps!);
  // The app is closed before the routes go, so nothing it had begun can reach past them; then opened again.
  const at = page.url();
  await page.goto('about:blank');
  await page.unrouteAll({ behavior: 'wait' });
  await page.context().unrouteAll({ behavior: 'wait' });
  s.ledger.maps!.outside.length = 0;
  await page.goto(at);
  await expect(page.locator('main')).toBeVisible();
  return engineHere(page, info, true);
}

test('the maps come from OpenFreeMap, with a readable credit; nothing asks the old map servers', async ({ page }, info) => {
  test.setTimeout(240_000);
  const s = await setUp(page, 'power', { gps: true, maps: true });
  const e = await routeFree(page, s, info);
  if (!canDraw(e)) { notProven(info); await cannotDrawHere(page, s, info); return; }
  await busyMonth(page);
  await explained(page, s, e, () => expect.poll(async () => ready(page).count(), { timeout: 60_000 }).toBeGreaterThan(8));
  await looksRight(s, info, 'the calendar with its map pictures');
  // The short credit, on each picture with room for it (Activities' rows have it on every size of screen).
  await go(page, '#/rides');
  await expect.poll(async () => ready(page).count(), { timeout: 60_000 }).toBeGreaterThan(0);
  await expect(ready(page).first().locator('.rt-credit')).toHaveText(/©/);

  await openRide(page, /Long ride/);
  const map = page.locator('.route-map');
  await explained(page, s, e, () => expect(map).toHaveAttribute('data-map-state', 'map', { timeout: 20_000 }));
  // The full credit, open, about 11 points, at ordinary contrast, and inside the map.
  const credit = map.locator('.maplibregl-ctrl-attrib');
  await expect(credit).toContainText('OpenStreetMap');
  await expect(credit).toContainText('OpenMapTiles');
  await expect(credit).toContainText('OpenFreeMap');
  const look = await credit.evaluate((e) => { const c = getComputedStyle(e); const r = e.getBoundingClientRect(), m = e.closest('.route-map')!.getBoundingClientRect(); return { size: parseFloat(c.fontSize), inside: r.left >= m.left - 1 && r.right <= m.right + 1 && r.bottom <= m.bottom + 1 && r.top >= m.top - 1, folded: e.classList.contains('maplibregl-compact') && !e.classList.contains('maplibregl-compact-show') }; });
  expect(look.size).toBeGreaterThanOrEqual(11);
  expect(look.inside).toBe(true);
  expect(look.folded).toBe(false);
  // The point that follows the chart's pointer shows on the map.
  if (!info.project.use.hasTouch) {
    const chart = page.locator('.rec-charts svg[aria-label$=" chart"]').first();
    const box = (await chart.boundingBox())!;
    await chart.hover({ position: { x: box.width * 0.4, y: box.height / 2 } });
    await expect(map.locator('.map-mark')).toBeVisible();
  }
  await looksRight(s, info, 'an activity with its map');
  // The description, the tiles (fetched by the map engine's workers) and the lettering all reached the stand-in's server.
  const served = await serverLedger(s.ledger.maps!.token);
  expect(served.described).toBeGreaterThan(0);
  expect(served.tiles).toBeGreaterThan(0);
  expect(served.glyphs).toBeGreaterThan(0);
  // Nothing the page asked, nor any worker's request the engine shows to Playwright, went to the old map servers or off
  // this machine at all. A worker's request the engine does not show (Apple's) is covered by the server's own count and
  // by the check of the published build (scripts/mapOrigin.mjs: OpenFreeMap's address and no other).
  expect(s.ledger.maps!.old, 'requests to the old map servers').toEqual([]);
  expect(s.ledger.maps!.outside, 'requests off this machine').toEqual([]);
  expect(s.problems).toEqual([]);
});

test('a small map picture is drawn once and kept: opened again, with the map service gone, it comes from this device', async ({ page }, info) => {
  test.setTimeout(240_000);
  const s = await setUp(page, 'power', { gps: true, maps: true });
  const e = await routeFree(page, s, info);
  if (!canDraw(e)) { notProven(info); await cannotDrawHere(page, s, info); return; }
  await busyMonth(page);
  // Every ride's picture is drawn, and only then counted.
  await explained(page, s, e, () => expect.poll(async () => (await ready(page).count()) > 8 && (await lines(page).count()) === 0, { timeout: 90_000 }).toBe(true));
  const shown = await ready(page).count();
  await expect.poll(async () => (await counts(page)).drawn, { timeout: 30_000 }).toBeGreaterThanOrEqual(shown);
  const first = await counts(page);
  // Each ride's picture was drawn once, however many times the page drew itself.
  expect(first.drawn).toBeLessThanOrEqual(shown + 2);

  // The map service goes away, and the app is opened again.
  await mapServiceGone(page, s.ledger.maps!);
  const tilesBefore = await tilesServed(s.ledger.maps!);
  await page.reload();
  await busyMonth(page);
  await explained(page, s, e, () => expect.poll(async () => ready(page).count(), { timeout: 30_000 }).toBe(shown));
  const again = await counts(page);
  expect(again.drawn, 'pictures drawn again').toBe(0);
  expect(again.kept).toBeGreaterThanOrEqual(shown);
  expect(await tilesServed(s.ledger.maps!)).toBe(tilesBefore);
  await looksRight(s, info, 'the calendar from kept pictures');
  expect(s.ledger.maps!.old).toEqual([]);
  expect(s.ledger.maps!.outside, 'requests off this machine').toEqual([]);
  expect(s.problems).toEqual([]);
});

test('a map that cannot be reached: the ride\'s line on a plain ground, a sentence, and the rest of the page', async ({ page }, info) => {
  test.setTimeout(240_000);
  // No map stand-in: every request for the map is refused, as with no connection.
  const s = await setUp(page, 'power', { gps: true });
  const e = await engineHere(page, info, false);
  await busyMonth(page);
  // Each ride's small picture is its line on a plain ground, never an empty box.
  await expect.poll(async () => lines(page).count(), { timeout: 30_000 }).toBeGreaterThan(8);
  expect(await ready(page).count()).toBe(0);
  for (const t of await lines(page).all()) expect(await t.locator('polyline').count()).toBe(2);

  await openRide(page, /Endurance/);
  const map = page.locator('.route-map');
  // An engine that can draw maps says the map could not be reached; one that cannot says so instead.
  await explained(page, s, e, () => expect(map).toHaveAttribute('data-map-state', canDraw(e) ? 'away' : 'none', { timeout: 30_000 }));
  await expect(map.locator('.map-note')).toHaveText(canDraw(e) ? 'The map could not be reached. Your ride is drawn on its own.' : 'This device cannot draw maps. Your ride is drawn on its own.');
  // The rest of the page did not wait: its charts and numbers are there.
  await expect(page.locator('.rec-charts svg').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Numbers' })).toBeVisible();
  // The line itself is drawn: a picture of the map box is not one plain color.
  const shot = await map.screenshot();
  const colors = new Set<number>();
  for (let i = 0; i < shot.length; i += 997) colors.add(shot[i]);
  expect(colors.size).toBeGreaterThan(3);
  await looksRight(s, info, 'an activity with no map');
  expect(s.problems).toEqual([]);
});

test('a device that cannot draw maps (no WebGL): the ride\'s line, a sentence, nothing held up, nothing asked of the map service', async ({ page }, info) => {
  test.setTimeout(240_000);
  await page.addInitScript(NO_WEBGL);
  const s = await setUp(page, 'power', { gps: true, maps: true });
  // Its own map service is there for the asking: it must not be asked.
  await useMapStandIn(page, s.ledger.maps!);
  await page.reload();
  await expect(page.locator('main')).toBeVisible();
  expect(canDraw(await engineHere(page, info, false)), 'WebGL taken away').toBe(false);
  await cannotDrawHere(page, s, info);
});
