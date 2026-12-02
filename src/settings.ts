/** The rider's settings and pages, kept on this phone. Defaults suit a new rider and are replaced by what they choose. */
import type { Look } from './engine/fields';

export type Units = 'imperial' | 'metric';
export type Theme = 'night' | 'day' | 'black';
/** S a third of the width, M half, L full width, XL full width and tall. FULL is the map filling the page. */
export type Size = 'S' | 'M' | 'L' | 'XL' | 'FULL';

export interface Block { id: string; kind: 'field' | 'map' | 'chart'; field?: string; look?: Look; size: Size }
export interface Page { id: string; name: string; blocks: Block[] }
export interface KnownSensor { id: string; name: string }

export interface Settings {
  ftp: number; maxHr: number; weightKg: number;
  units: Units; theme: Theme; autoPause: boolean;
  /** Wheel circumference in millimetres, for speed from a wheel sensor. */
  wheelMm: number;
  pages: Page[];
  sensors: KnownSensor[];
  /** Whether the rider has been through the first-run questions. */
  welcomed: boolean;
  /** Whether the rider has finished (or skipped) the welcome and setup shown on first open. */
  setupDone: boolean;
  /** Which set of built-in pages these settings have been offered. */
  version: number;
}

/** Raised when new built-in pages arrive, so a rider who already has pages is given the new ones as well. */
const VERSION = 2;

let seq = 0;
export const newId = () => `${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const f = (field: string, size: Size, look: Look = 'number'): Block => ({ id: newId(), kind: 'field', field, look, size });
const map = (size: Size): Block => ({ id: newId(), kind: 'map', size });
const chart = (size: Size): Block => ({ id: newId(), kind: 'chart', size });

/** The layouts a new page can start from. Each is only a starting point: every block can be changed. */
export const TEMPLATES: Array<{ name: string; hint: string; make: () => Block[] }> = [
  { name: 'Ring', hint: 'A glowing ring of zones, five minutes as bars', make: () => [f('p3', 'XL', 'ring'), f('p3', 'L', 'bars'), f('hr', 'S'), f('cad', 'S'), f('spd', 'S'), f('np', 'S'), f('if', 'S'), f('dist', 'S')] },
  { name: 'Flight deck', hint: 'Power and heart rate as sliding tapes', make: () => [f('p3', 'XL', 'tape'), f('hr', 'L', 'tape'), f('spd', 'S'), f('cad', 'S'), f('grade', 'S'), f('np', 'S'), f('if', 'S'), f('dist', 'S')] },
  { name: 'Ride chart', hint: 'The ride so far: the road and your power', make: () => [chart('XL'), f('p3', 'L'), f('hr', 'S'), f('cad', 'S'), f('spd', 'S'), f('np', 'S'), f('if', 'S'), f('asc', 'S')] },
  { name: 'Simple', hint: '3 fields · speed, distance, time', make: () => [f('spd', 'XL', 'fill'), f('dist', 'L'), f('movTime', 'L')] },
  { name: 'Power', hint: 'Dial, heart rate and the key numbers', make: () => [f('p3', 'XL', 'dial'), f('hr', 'M', 'trend'), f('cad', 'M', 'dial'), f('spd', 'M', 'bar'), f('dist', 'M'), f('np', 'S'), f('if', 'S'), f('movTime', 'S')] },
  { name: 'Power, in full', hint: '10 fields', make: () => [f('p3', 'M', 'fill'), f('pctFtp', 'M'), f('pAvg', 'M'), f('np', 'M'), f('if', 'M'), f('hr', 'M'), f('cad', 'M'), f('spd', 'M'), f('dist', 'M'), f('movTime', 'M')] },
  { name: 'Map and four', hint: 'Half map · 4 fields', make: () => [map('XL'), f('p3', 'M', 'fill'), f('spd', 'M'), f('hr', 'M'), f('dist', 'M')] },
  { name: 'Map', hint: 'Full map · 3 fields', make: () => [map('FULL'), f('spd', 'S'), f('dist', 'S'), f('movTime', 'S')] },
  { name: 'Climbing', hint: 'Gradient, height and effort', make: () => [f('grade', 'XL'), f('asc', 'M'), f('vam', 'M'), f('p3', 'M', 'zonebar'), f('hr', 'M'), f('alt', 'M', 'trend'), f('spd', 'M')] },
  { name: 'Laps', hint: 'This lap against the ride', make: () => [f('lapTime', 'L'), f('lapP', 'M'), f('lapNp', 'M'), f('lapSpd', 'M'), f('lapDist', 'M'), f('lapHr', 'M'), f('lapCad', 'M'), f('lastLapP', 'M'), f('lapN', 'M')] },
  { name: 'Heart rate', hint: 'For rides without a power meter', make: () => [f('hr', 'XL', 'dial'), f('spd', 'M', 'bar'), f('cad', 'M'), f('dist', 'M'), f('movTime', 'M'), f('hrAvg', 'S'), f('hrMax', 'S'), f('asc', 'S')] },
];
const tpl = (name: string): Page => ({ id: newId(), name, blocks: TEMPLATES.find((t) => t.name === name)!.make() });

export const defaults = (): Settings => ({
  ftp: 200, maxHr: 180, weightKg: 75, units: 'imperial', theme: 'night', autoPause: true, wheelMm: 2105,
  pages: [tpl('Ring'), tpl('Map and four'), tpl('Flight deck'), tpl('Ride chart'), tpl('Simple'), tpl('Climbing')],
  sensors: [], welcomed: false, setupDone: false, version: VERSION,
});

const KEY = 'antogoRideSettings';
export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const s = { ...defaults(), ...(JSON.parse(raw) as Partial<Settings>) };
    if (!Array.isArray(s.pages) || !s.pages.length) s.pages = defaults().pages;
    if ((JSON.parse(raw) as Partial<Settings>).version !== VERSION) {
      // The rider's own pages are kept exactly as they are; the new looks arrive as extra pages in front of them.
      const have = new Set(s.pages.map((p) => p.name));
      s.pages = [...['Ring', 'Flight deck', 'Ride chart'].filter((n) => !have.has(n)).map(tpl), ...s.pages];
      s.version = VERSION;
    }
    return s;
  } catch { return defaults(); }
}
export function saveSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* kept for this session only */ }
}
