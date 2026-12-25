/**
 * Plain-text copies of Help's lessons, made from the pages themselves so that the two never differ (Build 1, Stage 5a).
 *
 *   npx vite-node tools/lessonText.ts <folder>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LESSONS } from '../src/ui/help/lessons/lessons';
import { lessonText } from '../src/ui/help/lessons/text';

const out = process.argv[2];
if (!out) throw new Error('Say which folder.');
mkdirSync(out, { recursive: true });
for (const l of LESSONS) {
  const t = lessonText(l);
  writeFileSync(join(out, `${String(l.lesson).padStart(2, '0')}-${l.id}.md`), t.text);
  console.log(`${l.lesson}. ${l.title}: ${t.words} words, ${t.diagrams} diagrams`);
}
