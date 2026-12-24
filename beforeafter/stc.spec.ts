import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CURVE_SECONDS } from '../src/engine/progress';
import { answers, go, setUp } from '../journeys/rider';
import { NOW, onTheDay, prepare, SAFE, shooter } from './shots';

/**
 * The screens of a rider with an STC test (Build 1, Stage 3): the made-up rider of the approved pictures, 258 W, 14.3 kJ
 * and 60% back. Run with `npm run pictures -- <folder> --only stc`; the full set of pictures is of a rider without one.
 */
const OUT = process.env.PICTURES_OUT ?? '';
const AT = '2026-12-07T19:00:00.000Z';
const STC = { from: '2026-12-07', value: 14300, source: 'stc', lo: 12200, hi: 16400, back: 0.6, fast: 0.355, ftp: 258, ftpLo: 254, ftpHi: 262, tested: '2026-12-07', rampDate: '2026-12-01', rampFtp: 254, rideFtp: 250, at: AT };
const FOUND = { outcome: 'ok', watts: 280, easy: 127, share: 1.1, rampFtp: 254, rampDate: '2026-12-01', first: 650, second: 390, ftp: 258, ftpLo: 254, ftpHi: 262, stc: 14300, stcLo: 12200, stcHi: 16400, back: 0.6, fast: 0.355 };
type Row = { key: string; value: unknown };

/** Put straight into the app's store, from a page of the site that is not the app; then the app is opened again. */
async function seed(page: Page, settings: Row[], profile?: object, ride?: { date: string; name: string }): Promise<string> {
  await page.goto('./web-version.json');
  const id = await page.evaluate(({ settings, profile, ride }) => new Promise<string>((done, fail) => {
    const open = indexedDB.open('ride');
    open.onsuccess = () => {
      const tx = open.result.transaction(['settings', 'profile', 'rides', 'streams'], 'readwrite');
      for (const s of settings) if (s.value === null) tx.objectStore('settings').delete(s.key); else tx.objectStore('settings').put({ ...s, updatedAt: '2026-12-07T19:00:00.000Z' });
      if (profile) { const get = tx.objectStore('profile').get('me'); get.onsuccess = () => tx.objectStore('profile').put({ ...get.result, ...profile }); }
      let found = '';
      if (ride) tx.objectStore('rides').openCursor().onsuccess = (e) => {
        const c = (e.target as IDBRequest<IDBCursorWithValue | null>).result;
        if (!c) return;
        // Five four-minute efforts at 290 W, with four minutes easy between: a recording this rider's STC can be read on.
        if (c.value.date === ride.date && c.value.sport === 'ride') {
          found = c.value.id;
          const n = 3600, time = Array.from({ length: n }, (_, i) => i), watts = time.map((i) => (i >= 900 && i < 900 + 9 * 240 && Math.floor((i - 900) / 240) % 2 === 0 ? 290 : 150) + Math.round(5 * Math.sin(i / 7)));
          tx.objectStore('streams').put({ id: found, v: 99, time, watts, heartrate: watts.map((w) => Math.round(95 + w * 0.25)), cadence: time.map(() => 88) });
          c.update({ ...c.value, name: ride.name, stcSig: undefined, averagePower: Math.round(watts.reduce((a, w) => a + w, 0) / n), seconds: n });
        }
        c.continue();
      };
      tx.oncomplete = () => { open.result.close(); done(found); };
      tx.onerror = () => fail(tx.error);
    };
  }), { settings, profile, ride });
  await page.goto('./');
  await expect(page.locator('main')).toBeVisible();
  return id;
}

test('a rider with an STC test', async ({ page, context }, info) => {
  test.skip(!OUT || !/stc/.test(process.env.PICTURES_ONLY ?? ''), 'run through npm run pictures -- <folder> --only stc');
  const { app, size } = info.project.metadata as { app: string; size: string };
  const folder = join(OUT, info.project.name), at = shooter(folder, SAFE[size]);
  mkdirSync(folder, { recursive: true });
  /** One part of a long page, at its own size. */
  const part = async (name: string, css: string) => {
    // The page's head stays at the top as it scrolls, and would lie over the part.
    const still = await page.addStyleTag({ content: '.page-head { position: static !important; }' });
    await page.waitForTimeout(400); writeFileSync(join(folder, `${name}.png`), await page.locator(css).first().screenshot({ animations: 'disabled' }));
    await still.evaluate((el) => (el as unknown as HTMLElement).remove());
  };
  await prepare(context, app);
  await page.clock.setFixedTime(NOW);
  await answers(page);
  await onTheDay(() => setUp(page, 'power'));
  const history = { entries: [
    { from: '2026-08-04', value: 245, source: 'settings', at: AT }, { from: '2026-09-12', value: 247, source: 'test', note: 'Ramp Test', at: AT }, { from: '2026-10-14', value: 250, source: 'stc', tested: '2026-10-14', at: AT },
    { from: '2026-11-08', value: 253, source: 'rides', at: AT }, { from: '2026-12-01', value: 254, source: 'test', note: 'Ramp Test', at: AT }, { from: '2026-12-07', value: 258, source: 'stc', tested: '2026-12-07', at: AT },
  ] };
  const both = { entries: [{ ...STC, from: '2026-10-14', tested: '2026-10-14', value: 13500, lo: 11600, hi: 15300, back: 0.56, fast: 0.3, ftp: 250, ftpLo: 246, ftpHi: 254, rampDate: '2026-10-08', rampFtp: 247 }, STC] };
  await go(page, '#/today'); await page.getByText(/^Last synced/).first().waitFor(); await page.waitForTimeout(1500);

  // Before an STC test: a ramp test is needed first; then, with one, the test is set in watts.
  await go(page, '#/workout/lib-stc'); await at.take(page, 'stc-page-no-ramp');
  await go(page, '#/settings?open=thresholds'); await part('stc-thresholds-without', 'section:has(> #thresholds)');
  const rode = await seed(page, [{ key: 'ftpHistory', value: { entries: history.entries.filter((e) => e.from <= '2026-12-01') } }], { ftp: 254, ftpSetOn: '2026-12-01' }, { date: '2026-12-10', name: 'Hill repeats' });
  const [rampRide, testRide] = await page.evaluate(() => new Promise<string[]>((done) => {
    const open = indexedDB.open('ride');
    open.onsuccess = () => { const q = open.result.transaction('rides').objectStore('rides').getAll(); q.onsuccess = () => { const on = (d: string) => (q.result as Array<{ date: string; sport: string; id: string }>).filter((r) => r.sport === 'ride' && r.date <= d).sort((a, b) => b.date.localeCompare(a.date))[0].id; open.result.close(); done([on('2026-12-01'), on('2026-12-08')]); }; };
  }));
  const ramp: Row[] = [{ key: `testResult:${rampRide}`, value: { kind: 'ramp', v: 4, ftpEstimate: 254, bestMinuteWatts: 339, stepWatts: 20, ftpAction: 'updated', ftpBefore: 250 } }, { key: `rampPower:${rampRide}`, value: [[140, 300], [260, 60], [300, 60], [339, 60]] }];
  const asTest = async (id: string, name: string, date: string) => page.evaluate(({ id, name, date }) => new Promise<void>((done) => { const o = indexedDB.open('ride'); o.onsuccess = () => { const s = o.result.transaction('rides', 'readwrite').objectStore('rides'); s.get(id).onsuccess = (e) => { s.put({ ...(e.target as IDBRequest).result, name, date }).onsuccess = () => { o.result.close(); done(); }; }; }; }), { id, name, date });
  await seed(page, ramp);
  // From a page that is not the app: its background work would write a ride's old name back.
  await page.goto('./web-version.json'); await asTest(rampRide, 'Ramp Test', '2026-12-01'); await asTest(testRide, 'STC test', '2026-12-07'); await page.goto('./');
  await go(page, '#/today'); await go(page, '#/workout/lib-stc'); await at.take(page, 'stc-page');
  await go(page, '#/library?p=test'); await at.take(page, 'stc-library-tests');
  // The result on the test's own page: asked, then what an effort too long and one too short say.
  const result = async (name: string, value: object) => { await seed(page, [{ key: `stcTest:${testRide}`, value: { kind: 'stc', ...value } }]); await go(page, `#/rides/${testRide}`); await part(name, '.panel:has(> .test-res)'); };
  await result('stc-result', { ftpEstimate: 258, stc: FOUND });
  await result('stc-result-no-recovery', { ftpEstimate: 258, stc: { ...FOUND, second: 700, back: undefined, fast: undefined, noBack: 'longer' } });
  await result('stc-result-too-long', { stc: { ...FOUND, outcome: 'long', first: 1200, second: undefined, ftp: undefined, stc: undefined } });
  await result('stc-result-too-short', { stc: { ...FOUND, outcome: 'short', first: 212, second: undefined, ftp: undefined, stc: undefined } });
  await go(page, `#/rides/${rampRide}`); await part('stc-ramp-result-not-verified', '.panel:has(> .test-res)');

  // With it.
  await seed(page, [{ key: 'ftpHistory', value: history }, { key: 'stcHistory', value: both }, { key: `stcTest:${testRide}`, value: { kind: 'stc', ftpEstimate: 258, ftpAction: 'updated', ftpBefore: 254, stc: FOUND } }], { ftp: 258, ftpSetOn: '2026-12-07' }, { date: '2026-12-10', name: 'Hill repeats' });
  await page.waitForTimeout(3000);
  await go(page, '#/settings?open=thresholds'); await part('stc-thresholds', 'section:has(> #thresholds)');
  for (const n of ['FTP', 'STC', 'recovery', 'Set my zones from', 'How long can I hold']) await page.getByRole('button', { name: new RegExp(`${n}\\?$`) }).and(page.locator('.cx-i')).first().click();
  await page.getByText('Your FTP history').click(); await page.getByText('Your STC history').click();
  await part('stc-thresholds-open', 'section:has(> #thresholds)');
  await go(page, `#/rides/${rode}`); await page.locator('.ng-cell', { hasText: 'Peak STC use' }).waitFor({ timeout: 30_000 });
  await part('stc-activity-numbers', '.numgrid');
  await page.getByRole('button', { name: 'What peak stc use means' }).click(); await part('stc-activity-numbers-open', '.numgrid');
  await go(page, `#/rides/${testRide}`); await part('stc-result-in-use', '.panel:has(> .test-res)');
  await go(page, `#/rides/${rampRide}`); await part('stc-ramp-result-since-verified', '.panel:has(> .test-res)');
  await go(page, '#/library?p=vo2'); await at.take(page, 'stc-library');
  await go(page, '#/workout/lib-vo2-5x3'); await page.getByRole('button', { name: /STC demand\?$/ }).click(); await at.take(page, 'stc-demand');
  const beyond = page.locator('.stc-beyond').first();
  await go(page, '#/library?p=vo2'); const href = await page.locator('a', { has: beyond }).first().getAttribute('href');
  await go(page, href!); await page.getByRole('button', { name: /STC demand\?$/ }).click(); await at.take(page, 'stc-demand-beyond');
  await go(page, '#/lab'); await at.take(page, 'stc-lab');
  await go(page, '#/lab/chart/ftp?p=6m'); await at.take(page, 'stc-lab-ftp');
  await go(page, '#/lab/chart/power'); await at.take(page, 'stc-lab-power');
  await go(page, '#/lab/chart/tests'); await at.take(page, 'stc-lab-tests');
  // What Today says of a rise and of the test again.
  const old = { ...STC, from: '2026-10-05', tested: '2026-10-05', rampDate: '2026-09-29' };
  await seed(page, [{ key: 'ftpHistory', value: { entries: [{ from: '2026-10-05', value: 258, source: 'stc', tested: '2026-10-05', at: AT }] } }, { key: 'stcHistory', value: { entries: [old] } }, { key: `stcTest:${testRide}`, value: null }], { ftp: 258, ftpSetOn: '2026-10-05' });
  await go(page, '#/today'); await page.getByText(/verified 10 weeks ago/).waitFor(); await at.take(page, 'stc-today-retest');
  await seed(page, [{ key: 'ftpHistory', value: history }, { key: 'stcHistory', value: { entries: [{ ...STC, value: 10000, lo: 8500, hi: 11500 }] } }], { ftp: 258, ftpSetOn: '2026-12-07' });
  await go(page, '#/today'); await page.getByText(/^A ride shows more STC than your test/).waitFor({ timeout: 60_000 }); await at.take(page, 'stc-today-raise-stc');
  // Rides whose best efforts agree on one threshold, above what they showed on the day of the test.
  await page.goto('./web-version.json');
  await page.evaluate((w) => new Promise<void>((done) => { const o = indexedDB.open('ride'); o.onsuccess = () => { const tx = o.result.transaction('powerCurves', 'readwrite'), s = tx.objectStore('powerCurves'); s.getAll().onsuccess = (e) => { const c = (e.target as IDBRequest<Array<{ date: string; w: number[] }>>).result.sort((a, b) => b.date.localeCompare(a.date))[1]; s.put({ ...c, w }); }; tx.oncomplete = () => { o.result.close(); done(); }; }; }), CURVE_SECONDS.map((sec) => Math.round(280 + Math.min(500, 15000 / sec))));
  await seed(page, [{ key: 'stcHistory', value: { entries: [{ ...STC, rideFtp: 250 }] } }], { ftp: 258, ftpSetOn: '2026-12-07' });
  await go(page, '#/today'); await page.getByText(/^Your rides show your FTP has risen/).waitFor({ timeout: 60_000 }); await at.take(page, 'stc-today-raise-ftp');
  // Typed over by the rider, last: the entry stays in the history from here on.
  await go(page, '#/settings?open=thresholds'); await page.locator('.field:has(> label:text-is("FTP (watts)")) input').fill('245');
  await page.getByRole('button', { name: 'Save', exact: true }).click(); await page.waitForTimeout(3000); await part('stc-thresholds-typed-over', '.th-sum');
  writeFileSync(join(folder, 'not-settled-stc.txt'), at.missed.join('\n'));
});

test('the STC test being ridden', async ({ page, context }, info) => {
  test.setTimeout(420_000);
  test.skip(!OUT || !/stc/.test(process.env.PICTURES_ONLY ?? ''), 'run through npm run pictures -- <folder> --only stc');
  const { app, size } = info.project.metadata as { app: string; size: string };
  const at = shooter(join(OUT, info.project.name), SAFE[size]);
  await prepare(context, app);
  await page.clock.install({ time: NOW - 30 * 60_000 });
  await answers(page);
  await onTheDay(() => setUp(page, 'power'));
  await go(page, '#/settings');
  await page.getByRole('button', { name: /^Ride player/ }).click();
  await page.getByText('Practice with a simulated trainer', { exact: true }).locator('..').getByRole('button', { name: 'On', exact: true }).click();
  await go(page, '#/play/workout/lib-stc');
  await page.getByRole('button', { name: /^Smart trainer/ }).first().click();
  await page.getByRole('menuitem', { name: /Simulated smart trainer/i }).click();
  await page.waitForTimeout(900);
  const heart = page.locator('button.pl-dev', { hasText: /heart rate/i }).first();
  if (await heart.waitFor({ timeout: 5000 }).then(() => true, () => false)) { await heart.click(); await page.getByRole('menuitem', { name: /Simulated/ }).click(); await page.waitForTimeout(900); }
  await page.clock.pauseAt(NOW);
  await at.take(page, 'stc-player-ready', true);
  await page.getByRole('button', { name: /Start ride/ }).click();
  await page.clock.runFor((3 + 15 * 60 + 7 * 60) * 1000);
  await at.take(page, 'stc-player-effort', true);
  const workoutPage = page.locator('.rp-dots button', { hasText: 'Workout' }), ridePage = page.locator('.rp-dots button', { hasText: 'Ride' });
  if (await workoutPage.isVisible().catch(() => false)) { await workoutPage.click(); await page.clock.runFor(1000); await at.take(page, 'stc-player-effort-workout', true); await ridePage.click(); await page.clock.runFor(1000); }
  const step = (name: string) => page.locator('.rd-zone', { hasText: name });
  for (let i = 0; i < 80 && !(await step('Easy riding').isVisible()); i++) await page.clock.runFor(10_000);
  await page.clock.runFor(75_000);
  await at.take(page, 'stc-player-easy', true);
  for (let i = 0; i < 80 && !(await step('Cool down').isVisible()); i++) await page.clock.runFor(10_000);
  await page.clock.runFor(60_000);
  await at.take(page, 'stc-player-cool-down', true);
  await page.getByRole('button', { name: 'End ride' }).first().click();
  await page.clock.runFor(1500);
  await at.take(page, 'stc-player-result-summary', true);
  const result = page.locator('.rp-dots button', { hasText: 'Result' });
  if (await result.isVisible().catch(() => false)) { await result.click(); await page.clock.runFor(1000); await at.take(page, 'stc-player-result', true); }
});
