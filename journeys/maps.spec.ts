import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { go, looksRight, setUp, type Session } from './rider';
import { relayedCount, relayWorkerRequests } from './workerRelay';

/**
 * The maps (9 Dec 2026): every map is drawn from OpenFreeMap's tiles, here answered by the map stand-in (a made-up town,
 * journeys/mapStandin.ts), and nothing asks OpenStreetMap's own tile servers for anything. A calendar's small map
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

interface Engine { webgl2: boolean; webgl: boolean; workers: string; ua: string; relayed: boolean }
/** One look at the engine: WebGL 2 and WebGL as the map engine asks for them, and whether a request made from a worker
 *  reaches the stand-ins. */
async function probe(page: Page): Promise<Omit<Engine, 'relayed'> & { reached: boolean }> {
  let hits = 0;
  const PROBE = 'https://worker-probe.invalid/';
  await page.route(`${PROBE}**`, (r) => { hits++; return r.fulfill({ status: 200, body: 'ok', headers: { 'access-control-allow-origin': '*' } }); });
  const e = await page.evaluate(async (probe) => {
    const ask = (kind: string) => {
      try {
        const c = document.createElement('canvas');
        const g = c.getContext(kind, { alpha: true, depth: true, stencil: true, premultipliedAlpha: true }) as WebGLRenderingContext | null;
        g?.getExtension('WEBGL_lose_context')?.loseContext();
        return !!g;
      } catch { return false; }
    };
    const workers = await new Promise<string>((done) => {
      try {
        const w = new Worker(URL.createObjectURL(new Blob([`fetch('${probe}x').then((r) => r.text()).then((t) => postMessage('answered: ' + t), (e) => postMessage('failed: ' + e))`], { type: 'text/javascript' })));
        w.onmessage = (m) => { done(String(m.data)); w.terminate(); };
        setTimeout(() => done('no answer in 5 s'), 5000);
      } catch (x) { done(`no worker: ${x}`); }
    });
    return { webgl2: ask('webgl2'), webgl: ask('webgl'), workers, ua: navigator.userAgent };
  }, PROBE);
  await page.unroute(`${PROBE}**`);
  return { ...e, reached: hits > 0 };
}

/**
 * What this browser engine can do for the maps, asked of it directly, and said in the journey's output. Where a worker's
 * request does not reach the stand-ins (Playwright's Apple engine), the page's workers' requests are carried through the
 * page from then on (journeys/workerRelay.ts) and the page is opened again, so the map engine's tile requests reach the
 * stand-in there too; the probe is asked again, and says so. WORKER_RELAY=1 carries them through the page on any engine
 * (to check the relay itself on Chrome).
 */
async function engineHere(page: Page, info: TestInfo): Promise<Engine> {
  let e = await probe(page), relayed = false;
  const first = e.reached ? 'reached the stand-in' : `did not reach the stand-in (${e.workers})`;
  if (!e.reached || process.env.WORKER_RELAY) {
    await relayWorkerRequests(page);
    await page.reload();
    await expect(page.locator('main')).toBeVisible();
    e = await probe(page);
    relayed = true;
  }
  const out: Engine = { webgl2: e.webgl2, webgl: e.webgl, ua: e.ua, relayed, workers: `${e.workers} (${e.reached ? 'through the stand-in' : 'not through the stand-in'}${relayed ? ', carried through the page' : ''})` };
  const said = `${info.project.name}: WebGL 2 ${out.webgl2 ? 'yes' : 'no'}, WebGL ${out.webgl ? 'yes' : 'no'}; a worker's request at first ${first}${relayed ? `; now ${out.workers}` : ''}; ${out.ua}`;
  info.annotations.push({ type: 'map engine', description: said });
  console.log(`[map engine] ${said}`);
  // Whatever the engine, the map's requests must reach the stand-in, or the journey would check nothing.
  expect(e.reached, `a worker's request reaches the stand-in: ${said}`).toBe(true);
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
    e?.relayed ? `workers' requests carried through the page: ${await relayedCount(page).catch(() => '?')}` : '',
    `pictures: ${await ready(page).count()} ready, ${await lines(page).count()} line only; drawn ${c?.drawn}, kept ${c?.kept}, failed ${c?.failed}${c?.why ? `; last reason: ${c.why}` : ''}`,
    state ? `activity map: ${state}` : '',
    m ? `stand-in served: description ${m.described}, tiles ${m.tiles}, lettering ${m.glyphs}` : '',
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
  expect(s.ledger.maps!.described + s.ledger.maps!.tiles + s.ledger.maps!.glyphs, 'requests to the map service').toBe(0);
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

test('the maps come from OpenFreeMap, with a readable credit; nothing asks the old map servers', async ({ page }, info) => {
  test.setTimeout(240_000);
  const s = await setUp(page, 'power', { gps: true, maps: true });
  const e = await engineHere(page, info);
  if (!canDraw(e)) { notProven(info); await cannotDrawHere(page, s, info); return; }
  await busyMonth(page);
  await explained(page, s, e, () => expect.poll(async () => ready(page).count(), { timeout: 60_000 }).toBeGreaterThan(8));
  await looksRight(s, info, 'the calendar with its map pictures');
  // Where the workers' requests are carried through the page, the map's own tiles came that way.
  if (e.relayed) expect(await relayedCount(page), 'map requests carried through the page').toBeGreaterThan(0);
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
  expect(s.ledger.maps!.tiles).toBeGreaterThan(0);
  expect(s.ledger.maps!.glyphs).toBeGreaterThan(0);
  expect(s.ledger.maps!.old, 'requests to the old map servers').toEqual([]);
  expect(s.problems).toEqual([]);
});

test('a small map picture is drawn once and kept: opened again, with the map service gone, it comes from this device', async ({ page }, info) => {
  test.setTimeout(240_000);
  const s = await setUp(page, 'power', { gps: true, maps: true });
  const e = await engineHere(page, info);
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
  await page.unroute('https://tiles.openfreemap.org/**');
  const tilesBefore = s.ledger.maps!.tiles;
  await page.reload();
  await busyMonth(page);
  await explained(page, s, e, () => expect.poll(async () => ready(page).count(), { timeout: 30_000 }).toBe(shown));
  const again = await counts(page);
  expect(again.drawn, 'pictures drawn again').toBe(0);
  expect(again.kept).toBeGreaterThanOrEqual(shown);
  expect(s.ledger.maps!.tiles).toBe(tilesBefore);
  await looksRight(s, info, 'the calendar from kept pictures');
  expect(s.ledger.maps!.old).toEqual([]);
  expect(s.problems).toEqual([]);
});

test('a map that cannot be reached: the ride\'s line on a plain ground, a sentence, and the rest of the page', async ({ page }, info) => {
  test.setTimeout(240_000);
  // No map stand-in: every request for the map is refused, as with no connection.
  const s = await setUp(page, 'power', { gps: true });
  const e = await engineHere(page, info);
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
  expect(canDraw(await engineHere(page, info)), 'WebGL taken away').toBe(false);
  await cannotDrawHere(page, s, info);
});
