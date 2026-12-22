import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { LESSONS } from '../src/ui/help/lessons/lessons';
import { answers, go, setUp } from '../journeys/rider';
import { NOW, onTheDay, prepare, SAFE, shooter } from './shots';

/**
 * Help's lessons (Build 1, Stage 5a): the topic and each lesson, whole pages. Run with
 * `npm run pictures -- <folder> --only lesson`; the full set of pictures has them too.
 */
const OUT = process.env.PICTURES_OUT ?? '';

test('the lessons', async ({ page, context }, info) => {
  test.skip(!OUT, 'run through npm run pictures');
  const { app, size } = info.project.metadata as { app: string; size: string };
  const at = shooter(join(OUT, info.project.name), SAFE[size]);
  await prepare(context, app);
  await page.clock.setFixedTime(NOW);
  await answers(page);
  await onTheDay(() => setUp(page, 'power'));
  await go(page, '#/help');
  await at.take(page, 'lesson-00-help-home');
  await go(page, '#/help/t-numbers');
  await at.take(page, 'lesson-00-topic');
  for (const l of LESSONS) {
    await go(page, `#/help/${l.id}`);
    await expect(page.getByRole('heading', { level: 1, name: l.title })).toBeVisible();
    await at.take(page, `lesson-${String(l.lesson).padStart(2, '0')}-${l.id}`);
  }
});
