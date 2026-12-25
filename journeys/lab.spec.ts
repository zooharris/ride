import { expect, test } from '@playwright/test';
import { go, looksRight, makePlan, setUp } from './rider';

/**
 * The Lab (27 Nov 2026): the front page with its families, search, pins and the opening choice; a family's full list;
 * a measure opened in the one large view; and a rider with no data, who is never shown a line they did not ride.
 */

test('the Lab: families, search, a pin, a family list, and a measure opened large', async ({ page }, info) => {
  test.setTimeout(150_000);
  const s = await setUp(page, 'power');
  await go(page, '#/lab');
  await expect(page.getByRole('heading', { name: 'The Lab', level: 1 })).toBeVisible();
  // Ten families, each a list with the rider's newest values.
  await expect(page.locator('.lb-fam')).toHaveCount(10);
  const load = page.locator('.lb-fam[data-family="load"]');
  await expect(load).toContainText('Load and form');
  await expect(load.locator('.lb-fam-r em').first()).not.toHaveText('–');
  await looksRight(s, info, 'The Lab');
  // The same period choice as everywhere: it is kept in the address.
  await page.getByRole('radio', { name: '1 yr' }).click();
  await expect(page).toHaveURL(/p=1y/);
  // Search finds a measure by a plain word, and says so when it finds nothing.
  const search = page.getByPlaceholder('Search every chart and measure');
  await search.fill('sleep');
  await expect(page.locator('.lb-row[data-measure="sleep"]')).toBeVisible();
  await search.fill('qqqq');
  await expect(page.getByText('nothing for “qqqq”')).toBeVisible();
  await search.fill('resting');
  // Pin it: it then leads the front page.
  await page.getByRole('button', { name: 'Pin Resting heart rate to the top of the Lab' }).click();
  await search.fill('');
  await expect(page.getByRole('heading', { name: /Pinned/ })).toBeVisible();
  await expect(page.locator('.lb-row[data-measure="restingHr"]')).toBeVisible();
  // A family opens its full list; the period went with it.
  await load.click();
  await expect(page).toHaveURL(/#\/lab\/family\/load/);
  await expect(page.getByRole('heading', { name: 'Load and form', level: 1 })).toBeVisible();
  await expect(page.locator('.lb-row[data-measure="fitness"]')).toBeVisible();
  await expect(page.locator('.lb-row[data-measure="ramp"]')).toBeVisible();
  await looksRight(s, info, 'The Lab, a family');
  // A measure opens in the large view the Progress page uses, where others are laid over it.
  await page.locator('.lb-row[data-measure="fitness"]').click();
  const large = page.getByRole('dialog').first();
  await expect(large).toContainText('Fitness');
  await expect(large.getByRole('group', { name: 'Overlay' })).toBeVisible();
  await expect(page).toHaveURL(/big=fitness/);
  await looksRight(s, info, 'The Lab, a measure opened large');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Back returns to the front page as it was left, the pin still there.
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'The Lab', level: 1 })).toBeVisible();
  await expect(page.locator('.lb-row[data-measure="restingHr"]')).toBeVisible();
  // The opening choice is a phone's, where the menu has one entry for both: with both in the side menu it is not offered.
  if ((page.viewportSize()?.width ?? 0) >= 700) { await expect(page.getByRole('radio', { name: 'The Lab' })).toHaveCount(0); return; }
  await page.getByRole('radio', { name: 'The Lab' }).click();
  await expect(page.getByRole('radio', { name: 'The Lab' })).toHaveAttribute('aria-checked', 'true');
  // The choice is written to the device a moment after the press: let it land before the app is closed.
  await page.waitForTimeout(400);
  await page.reload();
  await go(page, '#/lab');
  await expect(page.getByRole('radio', { name: 'The Lab' })).toHaveAttribute('aria-checked', 'true');
});

test('the Lab for a rider who trains by heart rate: the power measures are empty and say why', async ({ page }, info) => {
  const s = await setUp(page, 'hr');
  await go(page, '#/lab/family/power');
  await expect(page.getByRole('heading', { name: 'Power', level: 1 })).toBeVisible();
  const np = page.locator('.lb-row[data-measure="np"]');
  await expect(np).toContainText('Needs rides recorded with power');
  await expect(np.locator('.lb-line, .lb-dot, .lb-bar')).toHaveCount(0);
  await go(page, '#/lab/family/heart');
  await expect(page.locator('.lb-row[data-measure="avgHr"] .lb-dot')).not.toHaveCount(0);
  await looksRight(s, info, 'The Lab, heart, a rider without power');
});

test('the Lab for a new rider: empty frames and reasons, never a line they did not ride', async ({ page }, info) => {
  const s = await setUp(page, 'new');
  await go(page, '#/lab');
  await expect(page.locator('.lb-fam')).toHaveCount(10);
  await expect(page.locator('.lb-fam[data-family="power"]')).toContainText('Needs rides recorded with power');
  await expect(page.locator('.lb-fam-r em:not(.no)')).toHaveCount(0);
  await looksRight(s, info, 'The Lab, a new rider');
  await go(page, '#/lab/family/body');
  await expect(page.locator('.lb-row:not(.wait)')).toHaveCount(0);
  await expect(page.locator('.lb-line, .lb-dot, .lb-bar')).toHaveCount(0);
  await expect(page.locator('.lb-row[data-measure="hrv"]')).toContainText('Needs overnight readings');
});

// Every tile on the Lab's front: the designed charts, then the Progress cards brought in whole (28 Nov 2026).
const TILES = 18;
const CHARTS = ['fitness', 'power', 'zones', 'heart', 'compare', 'breathing', 'durability', 'year', 'recovery', 'weight', 'pedal'];

test('the Lab\'s designed charts: a tile each, drawn from the rider\'s own data, and each opens with its sentence, its reading and its figures', async ({ page }, info) => {
  test.setTimeout(240_000);
  const s = await setUp(page, 'power');
  await go(page, '#/lab');
  await expect(page.locator('.lb-tile')).toHaveCount(TILES);
  // The rider has no breathing sensor: that tile is an empty frame with the reason, and no line.
  const breathing = page.locator('.lb-tile[data-chart="breathing"]');
  await expect(breathing).toContainText('Needs a breathing sensor');
  await expect(breathing.locator('.lb-tile-pic path, .lb-tile-pic rect')).toHaveCount(0);
  await expect(page.locator('.lb-tile[data-chart="fitness"] .lb-fig b')).toHaveText(/^\d+$/);
  await looksRight(s, info, 'The Lab, with its charts');
  for (const id of CHARTS.filter((c) => c !== 'breathing')) {
    await go(page, `#/lab/chart/${id}`);
    await expect(page.locator('.lc-lead')).toBeVisible();
    // "How to read this" is closed until asked for, so the chart is not pushed down the page; pressing it opens the words.
    const how = page.locator('.lc-howto').first();
    await expect(how.getByRole('button', { name: /How to read this/ })).toBeVisible();
    await expect(how.locator('.lc-how')).toHaveCount(0);
    await how.getByRole('button', { name: /How to read this/ }).click();
    await expect(how.locator('.lc-how')).toBeVisible();
    // The chart's own panel: on a page that opens with other panels (Have I improved?), it is not the first.
    // "Have I improved?" opens on an answer and its evidence; its charts have a journey of their own below.
    if (id !== 'compare') {
      await expect(page.locator('.lc-deep').filter({ hasText: 'In plain words' }).first()).toBeVisible();
      await expect(page.locator('.lc-body').first()).toBeVisible();
    }
    await looksRight(s, info, `The Lab, chart ${id}`);
  }
  // The reading follows the finger, and the figures open as a table.
  await go(page, '#/lab/chart/fitness');
  const before = await page.locator('.lc-read .lc-when').innerText();
  // Bring the plot to the middle of the screen first: on a small phone it starts below the fold, where no pointer reaches it.
  await page.locator('.lc-plot svg').first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await page.locator('.lc-plot svg').first().boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5);
  await expect(page.locator('.lc-read .lc-when')).not.toHaveText(before);
  await page.getByRole('button', { name: /^The figures/ }).click();
  await expect(page.locator('.lc-tw table tbody tr').first()).toBeVisible();
  // "What does this mean?" leads up to the question the chart bears on.
  await expect(page.getByRole('link', { name: /What does this mean\? Am I getting fitter\?/ })).toHaveAttribute('href', '#/insights/fitter');
  // A chart with nothing to draw says so, and what it needs.
  await go(page, '#/lab/chart/breathing');
  await expect(page.getByText('There is nothing to draw here yet. Needs a breathing sensor.')).toBeVisible();
});

test('the Lab\'s charts for a rider by heart rate and for a new rider: nothing drawn that they did not ride', async ({ page }, info) => {
  test.setTimeout(150_000);
  const s = await setUp(page, 'hr');
  await go(page, '#/lab');
  for (const id of ['power', 'durability']) await expect(page.locator(`.lb-tile[data-chart="${id}"]`)).toContainText('Needs rides recorded with power');
  // Records are for every rider (29 Nov 2026): one without a power meter has their rides, weeks and heart rate, and no power group.
  await expect(page.locator('.lb-tile[data-chart="records"]')).not.toContainText('Needs rides recorded with power');
  await go(page, '#/lab/chart/records');
  await expect(page.locator('.rk-groups button')).toHaveText(['Rides', 'Weeks and months', 'Heart rate']);
  await expect(page.locator('.rk-row').filter({ hasText: 'Longest ride' }).first()).toBeVisible();
  await looksRight(s, info, 'Records, a rider without power');
  await go(page, '#/lab');
  for (const id of ['fitness', 'zones', 'heart', 'year', 'recovery']) {
    await go(page, `#/lab/chart/${id}`);
    await expect(page.locator('.lc-lead')).toBeVisible();
    await looksRight(s, info, `The Lab, chart ${id}, a rider without power`);
  }
});

test('the Lab\'s charts for a new rider: every tile an empty frame with its reason', async ({ page }, info) => {
  const s = await setUp(page, 'new');
  await go(page, '#/lab');
  await expect(page.locator('.lb-tile')).toHaveCount(TILES);
  await expect(page.locator('.lb-tile.wait')).toHaveCount(TILES);
  await expect(page.locator('.lb-tile-pic path, .lb-tile-pic rect, .lb-tile-pic circle')).toHaveCount(0);
  await looksRight(s, info, 'The Lab, charts, a new rider');
});

test('a phone turned on its side: no Lab page runs off the edge of the screen', async ({ page }, info) => {
  test.skip(!info.project.name.startsWith('phone'), 'a phone on its side');
  test.setTimeout(240_000);
  const s = await setUp(page, 'power');
  await makePlan(page);
  // An iPhone held sideways: wide and short, with the menu in a strip down the left, and the room the notch and the
  // home bar take at each end, which a desktop browser does not have.
  await page.setViewportSize({ width: 844, height: 390 });
  await page.addStyleTag({ content: ':root{--safe-l:47px;--safe-r:47px}' });
  for (const id of ['#/lab', '#/lab/zones', ...CHARTS.filter((c) => c !== 'breathing').map((c) => `#/lab/chart/${c}`), '#/lab/chart/key', '#/lab/chart/tests', '#/insights', '#/library', '#/settings', '#/plan']) {
    await go(page, id);
    await page.addStyleTag({ content: ':root{--safe-l:47px;--safe-r:47px}' });
    await page.waitForTimeout(500);
    await looksRight(s, info, `Sideways, ${id}`);
  }
});

test('Zones: "Are my zones right?" shows the average steady effort in each power zone, with the exact gap one level down, and fits', async ({ page }, info) => {
  test.setTimeout(240_000);
  const s = await setUp(page, 'power');
  await go(page, '#/lab/chart/zones');
  // The rides are read second by second in the background; the chart appears once enough steady efforts are in.
  const chart = page.locator('svg[aria-label^="Your average steady effort"]');
  await expect(chart).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText('your average steady effort in each power zone')).toBeVisible();
  await expect(page.locator('.ze-tile').first()).toContainText('where your heart settles');
  await expect(page.locator('.ze-panel').first()).toBeVisible();
  // Nothing drawn runs outside the chart.
  const out = await chart.evaluate((el) => { const w = el.getBoundingClientRect().width; return [...el.querySelectorAll('rect')].filter((c) => Number(c.getAttribute('x')) < -0.5 || Number(c.getAttribute('x')) + Number(c.getAttribute('width')) > w + 0.5).length; });
  expect(out).toBe(0);
  await looksRight(s, info, 'Zones, are my zones right');
  // The dots chart and the boundary table are kept, one level down.
  await page.getByRole('button', { name: 'The exact gap at each boundary' }).click();
  await expect(page.locator('svg[aria-label^="Your settled heart rate"]')).toBeVisible();
  await expect(page.getByText('Zones above threshold').first()).toBeVisible();
  await looksRight(s, info, 'Zones, the exact gap at each boundary');
});

test('Have I improved?: an answer, four kinds of evidence, each one\'s chart a press away, and the repeats beneath', async ({ page }, info) => {
  test.setTimeout(240_000);
  const s = await setUp(page, 'power');
  await go(page, '#/lab/chart/compare');
  // The answer comes first, for the period chosen against the one before it.
  await expect(page.locator('.hv .lc-lead')).toContainText(/Yes\.|No\.|In part\.|About the same\.|Not enough to say yet\./);
  await expect(page.locator('.hv .lc-ctx')).toContainText('against');
  // The cards wherever the list would be squeezed (an upright phone, an upright iPad, a narrow window); the list beside a chart where there is real room.
  await expect(page.locator('.hv-card, button.hv-row').first()).toBeVisible();
  const narrow = (await page.locator('.hv-card').count()) > 0;
  if (narrow) {
    // An upright phone: four cards on one page, each ending in a bar that says what it does. Nothing leads to another screen.
    await expect(page.locator('.hv-card')).toHaveCount(4);
    await expect(page.locator('.hv-in')).toHaveCount(0);
    const card = page.locator('.hv-card').filter({ hasText: 'What the same work costs' });
    await card.getByRole('button', { name: /Show the chart/ }).click();
    await expect(card.locator('.hv-in svg').first()).toBeVisible();
    await expect(card.getByRole('button', { name: 'Display two efforts over each other' })).toBeVisible();
    await looksRight(s, info, 'Have I improved?, a card opened where it is');
    await card.getByRole('button', { name: /Hide the chart/ }).click();
    await expect(page.locator('.hv-in')).toHaveCount(0);
    await expect(page.locator('.hv-card').last().getByRole('button', { name: /Show the \d+ repeats?/ })).toBeVisible();
  } else {
    // With room: the four lines as a list, and the chosen line's chart beside it.
    await expect(page.locator('button.hv-row')).toHaveCount(4);
    await expect(page.locator('.hv-side svg').first()).toBeVisible();
    await page.locator('button.hv-row').filter({ hasText: 'What the same work costs' }).click();
    await expect(page.locator('.hv-side .hv-hh')).toContainText('What the same work costs');
    await expect(page.locator('.hv-side')).toContainText(/steady efforts? now/);
    await looksRight(s, info, 'Have I improved?, the list and a line\'s chart');
  }
  // Each line says what a change must pass to count, or what it still needs.
  await expect(page.locator('.hv').getByText(/counts beyond|are needed/).first()).toBeVisible();
  // The repeated workouts and rides, every attempt, and two efforts displayed over each other, are one press away on the same page.
  await page.getByRole('button', { name: /Every repeated workout and ride/ }).click();
  await expect(page.locator('.hv-repeats')).toContainText('Things you have done more than once');
  await expect(page.locator('.hv-repeats')).toContainText('displayed over each other');
  // A different period changes what is compared.
  const ctx = await page.locator('.hv .lc-ctx').innerText();
  await page.getByRole('radio', { name: /^4 w/ }).click().catch(() => page.getByRole('button', { name: /^4 w/ }).click());
  await expect(page.locator('.hv .lc-ctx')).not.toHaveText(ctx);
  await looksRight(s, info, 'Have I improved?');
});

test('Records: a scoreboard in four groups, and the history of a record one choice away', async ({ page }, info) => {
  test.setTimeout(180_000);
  const s = await setUp(page, 'power');
  await go(page, '#/lab/chart/records');
  // Four groups, power first for a rider with a power meter; each row a record beside the best in the period.
  await expect(page.locator('.rk-groups button')).toHaveText(['Power', 'Rides', 'Weeks and months', 'Heart rate']);
  await expect(page.locator('.rk-groups button.on')).toHaveText('Power');
  const rows = page.locator('button.rk-row');
  await expect(rows).toHaveCount(6);
  await expect(rows.first()).toContainText(/\d+ W/);
  // The period changes the middle column's heading, and nothing needs choosing first.
  await page.getByRole('radio', { name: '1 yr' }).click();
  await expect(page.locator('.rk-row.head')).toContainText('Last 1 yr');
  await page.getByRole('radio', { name: '3 mo' }).click();
  await expect(page.locator('.rk-row.head')).toContainText('Last 3 mo');
  // Choosing a row shows how that record has moved, and says which record it is.
  await rows.filter({ hasText: '20 min' }).click();
  const chart = page.locator('svg[aria-label^="Best 20 minutes of power"]');
  await expect(chart).toBeVisible();
  await expect(page.locator('.rk-hh')).toContainText('Best 20 minutes of power');
  // By the screen's width, not the project's name: the Apple-engine iPhone is a phone too (30 Nov 2026).
  const narrow = (page.viewportSize()?.width ?? 999) < 540;
  if (narrow) {
    // On an upright phone the history takes the scoreboard's place, with the group still marked and a way back.
    await expect(page.locator('.rk-groups button.on')).toHaveText('Power');
    await expect(page.locator('.rk-crumb')).toContainText('Power › Best 20 min');
    await expect(rows).toHaveCount(0);
  } else await expect(rows.filter({ hasText: '20 min' })).toHaveClass(/on/);
  // A week pressed stays chosen once the pointer has gone.
  await chart.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await chart.boundingBox())!;
  const before = await page.locator('.rk-read small').innerText();
  await page.mouse.click(box.x + 44 + 30, box.y + box.height / 2);
  await page.mouse.move(box.x + box.width / 2, box.y - 40);
  await expect(page.locator('.rk-read small')).not.toHaveText(before);
  await expect(page.locator('.rk-read')).toContainText(/\d+ W/);
  await looksRight(s, info, 'Records, a record opened');
  if (narrow) { await page.getByRole('button', { name: /All power records/ }).click(); await expect(rows).toHaveCount(6); }
  // The other groups: rides with both speeds, weeks and months, heart rate.
  await page.getByRole('radio', { name: 'Rides' }).click();
  await expect(page.locator('.rk-row').filter({ hasText: 'Longest ride' }).first()).toBeVisible();
  await expect(page.locator('.rk-row').filter({ hasText: 'Biggest Effective Load' })).toBeVisible();
  await looksRight(s, info, 'Records, rides');
  await page.getByRole('radio', { name: 'Weeks and months' }).click();
  await expect(page.locator('.rk-row').filter({ hasText: 'Biggest week' }).first()).toBeVisible();
  await page.getByRole('radio', { name: 'Heart rate' }).click();
  await expect(page.locator('.rk-row').filter({ hasText: 'Highest reached' })).toBeVisible();
  await looksRight(s, info, 'Records, heart rate');
  // The page that used to hold heart-rate records now lands here.
  await go(page, '#/lab/chart/hrrecords');
  await expect(page.getByRole('heading', { name: 'Records', level: 1 })).toBeVisible();
});
