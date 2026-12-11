import { BIKE_COMPUTER_NAME, isBikeComputer } from '../appName';

/**
 * The rider's devices, in words (10 Dec 2026). A device's code ("Mac-l8ud", "iPhone-i8xm") is how the copies of the
 * app tell each other apart, and never changes; the rider never reads it. A device is shown by the name the rider gave
 * it ("This device is called"), or, with none, by what it is ("a Mac", "an iPad"). Two alike with no name of their
 * own are counted ("2 Macs"), never told apart by their codes.
 *
 * A device's name as its other devices learn it is the one it was given, or what it is: "iPad", or "Safari on an iPad"
 * in a browser. With neither known, its code says only what the device took itself for when it was first opened, and
 * an iPad took itself for a Mac: so a code beginning "Mac" is "a Mac or an iPad".
 */
export interface KnownDevice { id?: string; name?: string }

/** What a device is, when its name is only that ("Mac", "iPad"): the words with which to say "a …" and "2 …". */
const KINDS: Record<string, { one: string; many: string }> = {
  Mac: { one: 'a Mac', many: 'Macs' },
  iPhone: { one: 'an iPhone', many: 'iPhones' },
  iPad: { one: 'an iPad', many: 'iPads' },
  'Android device': { one: 'an Android device', many: 'Android devices' },
  'Windows PC': { one: 'a Windows PC', many: 'Windows PCs' },
  computer: { one: 'a computer', many: 'computers' },
  device: { one: 'a device', many: 'devices' },
  // From a code alone (see above).
  'Mac or iPad': { one: 'a Mac or an iPad', many: 'Macs or iPads' },
};

/** What a code alone says of a device. */
function kindOfCode(id: string): string {
  if (isBikeComputer(id)) return BIKE_COMPUTER_NAME;
  const pre = id.split('-')[0];
  return pre === 'Mac' ? 'Mac or iPad' : pre === 'iPhone' ? 'iPhone' : pre === 'iPad' ? 'iPad' : pre === 'Android' ? 'Android device' : pre === 'Windows' ? 'Windows PC' : 'device';
}

/** The key a device is counted under: its name as given, or what it is. */
function keyOf(d: KnownDevice): string {
  const name = d.name?.trim();
  if (name) return name;
  return d.id ? kindOfCode(d.id) : 'device';
}

/** One device in words: its name, or "a Mac". Never its code. */
export function deviceWords(d: KnownDevice): string {
  const k = keyOf(d);
  return KINDS[k]?.one ?? k;
}

/** The same at the start of a sentence: "A Mac", "An iPad"; a name the rider gave stays as they wrote it. */
export const deviceWordsFirst = (d: KnownDevice): string => deviceWords(d).replace(/^(an?) /, (_m, a: string) => `${a[0].toUpperCase()}${a.slice(1)} `);

/** Several devices in words: "Todd's iPad, an iPhone and 2 Macs". Never their codes. Empty for none. */
export function devicesWords(list: KnownDevice[]): string {
  const counts = new Map<string, number>();
  for (const d of list) { const k = keyOf(d); counts.set(k, (counts.get(k) ?? 0) + 1); }
  const parts = [...counts].map(([k, n]) => {
    if (n === 1) return KINDS[k]?.one ?? k;
    if (KINDS[k]) return `${n} ${KINDS[k].many}`;
    // "Safari on a Mac", twice: "Safari on 2 Macs". A name the rider gave two devices: said as such.
    const on = /^(.+) on an? (.+)$/.exec(k);
    if (on && KINDS[on[2]]) return `${on[1]} on ${n} ${KINDS[on[2]].many}`;
    return `${n} devices called “${k}”`;
  });
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/**
 * The folder check's own small file, with the device's name for the rider on a line of its own (10 Dec 2026). The
 * first line is as it always was; a copy of the app from before then compares its own file whole and never reads
 * another device's, so the line it does not know of changes nothing for it.
 */
export function checkText(id: string, name: string, at = new Date().toISOString()): string {
  return `Antogo folder check, ${id}, ${at}\n${JSON.stringify({ name })}`;
}
/** The name in another device's check file, when it carries one. */
export function checkName(text: string | null | undefined): string | undefined {
  const line = text?.split('\n')[1];
  if (!line) return undefined;
  try { const n = (JSON.parse(line) as { name?: unknown }).name; return typeof n === 'string' && n.trim() ? n.trim().slice(0, 60) : undefined; } catch { return undefined; }
}
