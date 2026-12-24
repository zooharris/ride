// Contact sheets of the pictures everyScreen.mjs took:  node scripts/everyScreenSheets.mjs <pictures> <sheets> [across] [down] [cell width] [name part,…]
import sharp from 'sharp';
import { mkdirSync, readdirSync } from 'node:fs';
const [dir, out, across = '8', down = '2', width = '240', only = ''] = process.argv.slice(2);
const A = Number(across), D = Number(down), W = Number(width);
mkdirSync(out, { recursive: true });
const of = new Map();
for (const f of readdirSync(dir).filter((x) => x.endsWith('.jpg') && (!only || only.split(',').some((p) => x.includes(p))))) {
  const [phone, look, name] = f.slice(0, -4).split('--'), long = /^help-\d/.test(name), k = `${phone}-${look}${long ? '-help' : ''}`;
  of.set(k, [...(of.get(k) ?? []), { f, name, long }]);
}
const order = ['home', 'menu', 'workout-p', 'workouts', 'route', 'weather', 'page', 'profile', 'watch', 'settings', 'activities', 'summary', 'device', 'di2', 'help', 'first', 'ready', 'fields', 'next', 'climb', 'map', 'state', 'workout', 'steps', 'strip', 'unknown', 'chooser'];
const rank = (n) => { const i = order.findIndex((o) => n.startsWith(o)); return i < 0 ? 99 : i; };
for (const [k, all] of of) {
  all.sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name));
  const long = all[0].long, H = long ? 1500 : Math.round(W * (k.startsWith('se') ? 1.8 : 2.2)), n = long ? 5 : A * D, rows = long ? 1 : D, cols = long ? 5 : A, w = long ? 380 : W;
  for (let i = 0; i < all.length; i += n) {
    const parts = await Promise.all(all.slice(i, i + n).flatMap((p, j) => {
      const x = (j % cols) * (w + 8), y = Math.floor(j / cols) * (H + 24);
      return [sharp(`${dir}/${p.f}`).resize({ width: w, height: H, fit: 'inside' }).toBuffer().then((input) => ({ input, left: x, top: y + 18 })),
        { input: Buffer.from(`<svg width="${W}" height="18"><text x="2" y="13" font-family="sans-serif" font-size="12" fill="#fff">${p.name.replaceAll('&', '&amp;')}</text></svg>`), left: x, top: y }];
    }));
    await sharp({ create: { width: cols * (w + 8), height: rows * (H + 24), channels: 3, background: '#444' } }).composite(parts).jpeg({ quality: 88 }).toFile(`${out}/${k}-${String(i / n + 1).padStart(2, '0')}.jpg`);
  }
  console.log(k, all.length);
}
