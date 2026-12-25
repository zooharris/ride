/** Writes the prompts, the list for the one-command program and the hand route's page:  node tools/pictures-kit/run.mjs prompts <kit folder> */
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PILOT, moments } from './poses';
import { BACKGROUND, COMMON_NOT, FIX, GIF, LETTER, PERSON, SAID, SHEET_CHECK, STYLE, sheetPrompt } from './words';

const kit = resolve(process.argv[2]); for (const d of ['prompts', 'sheet', 'returned', 'accepted']) mkdirSync(join(kit, d), { recursive: true });
interface Job { name: string; order: number; kind: 'sheet' | 'start' | 'later'; size: string; attach: string[]; prompt: string; title: string }
const jobs: Job[] = [];
for (const who of ['woman', 'man'] as const) jobs.push({ name: `sheet-${who}`, order: jobs.length + 1, kind: 'sheet', size: '1536x1024', title: `Character sheet: the ${who}`, attach: [`sheet/today-${who}.png`], prompt: sheetPrompt(who) });
const all = PILOT.flatMap((p) => moments(p).map((m) => ({ p, m })));
for (const { p, m } of [...all.filter((x) => x.m === 'start'), ...all.filter((x) => x.m !== 'start')]) {
  const s = SAID[p.id], hold = moments(p).length === 1, later = m !== 'start', who = p.who, moment = hold ? 'the held position' : m === 'middle' ? 'the middle, halfway through the movement' : `the ${m}`;
  const lines = [
    `Attached picture 1 is the POSE GUIDE: a plain gray mannequin with blue-gray equipment. Attached picture 2 is the CHARACTER SHEET of the ${who}.${later ? ' Attached picture 3 is the finished START picture of this same exercise.' : ''}`, '',
    `TASK: Redraw the pose guide exactly, with the same joint angles, the same camera, the same framing and the same size and place in the square, as the ${who} on the character sheet. This is ${moment} of the exercise "${s.name}". ${p.says}.`,
    'In the guide the right arm and right leg are light gray and the left arm and left leg are dark gray. This shows only which is which; do not copy the grays. The mannequin gives the pose, not the body shape: take the face, hair, body, clothes and shoes from the character sheet.',
    ...(later ? [`From picture 3 take the ${who}'s look, the drawing style, and the size${s.gear === 'None.' ? '' : ', and the design and size of the equipment'}. Whatever stands still in this exercise (${s.still}) stays in exactly the same place. Do not take its pose: the pose comes only from picture 1.`] : []), '',
    STYLE, '', PERSON[who], '', `EQUIPMENT: ${s.gear} Draw it in these colors, in the place and size shown in the pose guide.`.replace('None. Draw it in these colors, in the place and size shown in the pose guide.', 'none. Draw only the person.'), '',
    'MUST BE TRUE', ...[...s.at[m]!, ...s.always].map((x) => `- ${x}`), '', `MUST NOT APPEAR: ${COMMON_NOT}${s.not ? `; ${s.not}` : ''}.`, '',
    'OUTPUT: one single picture, square, 1024 x 1024 pixels, one figure, the whole body and all equipment in view with a clear margin on every side.', '{BACKGROUND}',
  ];
  const name = `${p.id}-${LETTER[m]}`;
  jobs.push({ name, order: jobs.length + 1, kind: later ? 'later' : 'start', size: '1024x1024', title: `${s.name}: ${hold ? 'the hold' : m}`, attach: [`pose/${p.id}-${m}.png`, `accepted/sheet-${who}.png`, ...(later ? [`accepted/${p.id}-a.png`] : [])], prompt: lines.join('\n') });
}
const byHand = (j: Job) => j.prompt.replace('{BACKGROUND}', BACKGROUND.hand);
for (const j of jobs) writeFileSync(join(kit, 'prompts', `${String(j.order).padStart(2, '0')}-${j.name}.txt`), `${byHand(j)}\n`);
writeFileSync(join(kit, 'prompts', 'style-lock.txt'), `${STYLE}\n`);
writeFileSync(join(kit, 'prompts', '31-optional-squat-gif.txt'), `${GIF}\n`);
writeFileSync(join(kit, 'prompts', 'fixes.txt'), `${FIX.map(([t, x]) => `${t.toUpperCase()}\n${x}`).join('\n\n')}\n`);
writeFileSync(join(kit, 'manifest.json'), `${JSON.stringify({ background: BACKGROUND.api, jobs: jobs.map(({ name, kind, size, attach, prompt, title }) => ({ name, title, kind, size, attach, prompt })) }, null, 1)}\n`);
const block = (t: string) => ['```text', t, '```'];
const step = (j: Job) => [`### ${j.order}. ${j.title}`, '', '**Attach, in this order:**', ...j.attach.map((a, i) => `${i + 1}. \`${a}\``), '', `**Save the result as:** \`returned/${j.name}.png\``, '', `**Paste** (the same text is in \`prompts/${String(j.order).padStart(2, '0')}-${j.name}.txt\`):`, '', ...block(byHand(j)), ''];
writeFileSync(join(kit, 'prompts.md'), [
  '# The prompts, in the order to run them', '', 'This page is for the route by hand, in ChatGPT. Read `START-HERE.md` first. All file names are inside the `pictures-kit` folder.', '',
  '- **Steps 1 and 2** make the two character sheets. Accept them before you go on: every other picture follows them.',
  `- **Steps 3 to ${2 + all.filter((x) => x.m === 'start').length}** make the start picture of each exercise.`, `- **Steps ${3 + all.filter((x) => x.m === 'start').length} to ${jobs.length}** make the middle and the finish. Each needs the accepted start picture of its own exercise.`,
  '- Start a new chat for each exercise, and use that chat for all pictures of that exercise.', '- When you like a picture, move it from the `returned` folder to the `accepted` folder.',
  '- The letter at the end of a name is the moment: **a** is the start or the hold, **m** is the middle, **b** is the finish. The app uses the same names.',
  '- The magenta background looks strange on purpose. Claude removes it. *Try, if you like:* ask for "a transparent background" instead. If the picture comes back with a drawn checkerboard or a white background, go back to magenta.', '',
  '## The style lock', '', 'It is already inside every prompt below. Paste it at the top of any other picture you ask for.', '', ...block(STYLE), '',
  '## When a picture is not right', '', 'Reply in the same chat with one of these. After two failed corrections, start a new chat and run the step again: long chats drift.', '', ...FIX.flatMap(([t, x]) => [`**${t}**`, '', ...block(x), '']),
  '## The character sheets', '', '**Accept a sheet only when all of this is true.** Otherwise reply with one of the corrections above, or run the step again.', '', ...SHEET_CHECK.map((x) => `- [ ] ${x}`), '', 'If you prefer the woman in the shorter sports top of today, replace "that reaches the waistband" with "that ends just below the ribs" and tell Claude, so that every later prompt says the same.', '', ...jobs.filter((j) => j.kind === 'sheet').flatMap(step), '## The start pictures', '', ...jobs.filter((j) => j.kind === 'start').flatMap(step), '## The middle and finish pictures', '', ...jobs.filter((j) => j.kind === 'later').flatMap(step),
  '## Optional, last: one moving picture made by ChatGPT', '', 'ChatGPT can now make short animated pictures (GIF). Try it once, on the squat, after its three pictures are accepted. If ChatGPT refuses, or the person changes from frame to frame, leave it: the three pictures are enough for the loop. If it is clean, Claude can take its frames apart and use them, and the movement will be much smoother.', '', '**Attach:** `accepted/bw-squat-a.png`, `accepted/bw-squat-m.png`, `accepted/bw-squat-b.png`', '', '**Save the result as:** `returned/bw-squat-loop.gif`', '', ...block(GIF), '',
].join('\n'));
copyFileSync('tools/pictures-kit/make_pictures.py', join(kit, 'make_pictures.py'));
console.log(`${jobs.length} prompts`);
