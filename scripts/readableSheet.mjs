// A contact sheet from the pictures of scripts/readable.mjs --out <dir> --pictures. Each picture is named; several rows can
// come from different folders (before and after).  node scripts/readableSheet.mjs <out.png> <columns> <label=file> …
import sharp from 'sharp';
const [out, cols, ...items] = process.argv.slice(2), C = Number(cols), w = 393, h = 852, cap = 40, gap = 14;
const cells = await Promise.all(items.map(async (x) => { const i = x.lastIndexOf('='); return { label: x.slice(0, i), png: await sharp(x.slice(i + 1)).resize(w, h).png().toBuffer() }; }));
const rows = Math.ceil(cells.length / C), W = C * (w + gap) + gap, H = rows * (h + cap + gap) + gap;
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const at = (i) => ({ left: gap + (i % C) * (w + gap), top: gap + Math.floor(i / C) * (h + cap + gap) });
const words = `<svg width="${W}" height="${H}">${cells.map((c, i) => `<text x="${at(i).left + 4}" y="${at(i).top + 27}" font-family="sans-serif" font-size="21" font-weight="700" fill="#111">${esc(c.label)}</text>`).join('')}</svg>`;
await sharp({ create: { width: W, height: H, channels: 3, background: '#d8dbe0' } }).composite([{ input: Buffer.from(words) }, ...cells.map((c, i) => ({ input: c.png, left: at(i).left, top: at(i).top + cap }))]).png().toFile(out);
