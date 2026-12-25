/**
 * Draws the pose guides (25 Dec 2026):  node tools/pictures-kit/run.mjs guides <folder> [exercise …]
 * Writes <folder>/<id>-<moment>.png (square), <folder>/landscape/…, the contact sheet beside the folder, and into
 * tools/pictures-kit/data what the checking tool needs: where the body and the equipment are, and each joint's place.
 */
import sharp from 'sharp';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Body, V } from '../../src/art/figures/body';
import { along } from '../../src/art/figures/body';
import { draw, extent, eye, flat, type Window } from './mesh';
import { PILOT, body, moments, scene } from './poses';

const [, , out, ...only] = process.argv; const dir = resolve(out), DATA = resolve('tools/pictures-kit/data');
for (const d of [dir, join(dir, 'landscape'), DATA]) mkdirSync(d, { recursive: true });
const POINTS = (b: Body): Record<string, V> => ({ head: b.head, neck: b.neck, hip: b.hip, shoulderR: b.armR.top, shoulderL: b.armL.top, elbowR: b.armR.mid, elbowL: b.armL.mid, handR: b.gripR, handL: b.gripL, kneeR: b.legR.mid, kneeL: b.legL.mid, ankleR: b.legR.end, ankleL: b.legL.end, toeR: along(b.footR.ankle, b.footR.b.f, 0.12), toeL: along(b.footL.ankle, b.footL.b.f, 0.12) });
const file = join(DATA, 'joints.json'), data: Record<string, unknown> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
const window = (b: [number, number, number, number], ratio: number, room = 0.075): Window => {
  const w0 = b[2] - b[0], h0 = b[3] - b[1], h = Math.max(h0, w0 / ratio) / (1 - 2 * room), w = h * ratio; return { x: (b[0] + b[2]) / 2 - w / 2, y: (b[1] + b[3]) / 2 - h / 2, w, h };
};
const LABEL = 26, cells: Array<{ input: Buffer; name: string }>[] = [];
for (const p of PILOT) {
  if (only.length && !only.includes(p.id)) continue;
  const frames = moments(p).map((m) => ({ m, solids: scene(p, m), b: body(p, m) })), e = eye(p.view);
  const ext = frames.map((f) => extent(f.solids, p.view)), all: [number, number, number, number] = [Math.min(...ext.map((x) => x[0])), Math.min(...ext.map((x) => x[1])), Math.max(...ext.map((x) => x[2])), Math.max(...ext.map((x) => x[3]))];
  const row: Array<{ input: Buffer; name: string }> = [];
  for (const { m, solids, b } of frames) {
    const name = `${p.id}-${m}`, W = 1024, win = window(all, 1), g = draw(solids, p.view, win, W, W, 0);
    await sharp(g.rgb, { raw: { width: W, height: W, channels: 3 } }).png().toFile(join(dir, `${name}.png`));
    await sharp(g.kind, { raw: { width: W, height: W, channels: 1 } }).resize(256, 256).png().toFile(join(DATA, `${name}.png`));
    const lw = window(all, 1.5), l = draw(solids, p.view, lw, 1536, 1024, 0);
    await sharp(l.rgb, { raw: { width: 1536, height: 1024, channels: 3 } }).png().toFile(join(dir, 'landscape', `${name}.png`));
    const k = 1 / win.w, joints = Object.fromEntries(Object.entries(POINTS(b)).map(([n, v]) => { const [x, y] = flat(v, e); return [n, [+((x - win.x) * k).toFixed(4), +((win.y + win.h - y) * k).toFixed(4)]]; }));
    data[name] = { floor: +((win.y + win.h) * k).toFixed(4), metre: +k.toFixed(4), joints };
    row.push({ name, input: await sharp(g.rgb, { raw: { width: W, height: W, channels: 3 } }).resize(460, 460).png().toBuffer() });
  }
  cells.push(row); console.log(p.id);
}
writeFileSync(file, `${JSON.stringify(data, null, 1)}\n`);
const S = 470, rows = cells.length, half = Math.ceil(rows / 2), svg = (t: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="460" height="${LABEL}"><text x="4" y="18" font-family="Arial" font-size="17" fill="#14181F">${t}</text></svg>`);
await sharp({ create: { width: S * 6 + 40, height: half * (S + LABEL), channels: 3, background: '#D7DBE2' } }).composite(cells.flatMap((r, i) => r.flatMap((c, j) => { const left = j * S + (i >= half ? 3 * S + 40 : 0), top = (i % half) * (S + LABEL); return [{ input: svg(c.name), left, top }, { input: c.input, left, top: top + LABEL }]; }))).png().toFile(join(only.length ? '/tmp' : dirname(dir), 'pose-sheet.png'));
