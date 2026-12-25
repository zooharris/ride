/**
 * The weather where the rider is (4 Dec, build 4): Apple's weather service on the iPhone, asked a few times an hour at
 * most and kept, so Home and the weather page always have the last answer, with its time. Also the scene it makes
 * (time of day and sky) and tonight's moon, worked out on the phone.
 */

export interface WxNow { t: number; cond: string; symbol: string; tempC: number; feelsC: number; windMs: number; windDeg: number; gustMs?: number; day: boolean; cloud: number; humidity: number }
export interface WxHour { t: number; cond: string; symbol: string; tempC: number; windMs: number; windDeg: number; gustMs?: number; rain: number; day: boolean }
/** One minute of Apple's next-hour rain forecast, where it is offered: the chance, and how hard (millimetres an hour). */
export interface WxMinute { t: number; chance: number; mmh: number; kind?: string }
export interface WxDay { t: number; cond: string; symbol: string; hiC: number; loC: number; rain: number; windMs: number; windDeg: number; rise?: number; set?: number }
export interface Weather {
  at: number; lat: number; lon: number; place?: string;
  now: WxNow; hours: WxHour[]; days: WxDay[];
  /** The next hour minute by minute, only where Apple offers it (the US, the UK, Ireland, Australia and Japan when written). */
  minutes?: WxMinute[];
  /** Apple's credit, which must be shown with the forecast: its mark (for dark and light backgrounds) and its legal page. */
  service?: string; markDark?: string; markLight?: string; legal?: string;
}

/** How often the weather is asked for, and how old it may be before it is called out of date. */
export const WX = { everyMin: 20, ridingEveryMin: 10, movedKm: 10, staleHours: 3 } as const;

/** The place the weather is asked for: the position to two decimals of a degree, so it is off by under half a mile
 *  (0.8 km). The exact position never goes to Apple's weather or place-name service (24 Dec). The forecast on the screen
 *  is already kept until the rider has moved WX.movedKm, so this is far inside what it was ever good to. */
export const weatherPlace = (lat: number, lon: number): { lat: number; lon: number } => ({ lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 });

// ── The sky the weather makes ──────────────────────────────────────────────

export type Sky = 'clear' | 'partly' | 'overcast' | 'rain' | 'snow' | 'fog' | 'storm';
export type Period = 'dawn' | 'day' | 'dusk' | 'night';

/** Apple's condition names, sorted into the skies the scene can draw. */
export function skyOf(cond: string | undefined): Sky {
  const c = (cond ?? '').toLowerCase();
  if (/thunder|storm|hurricane|tropical/.test(c)) return 'storm';
  if (/snow|flurr|blizzard|sleet|wintry|hail|freezing/.test(c)) return 'snow';
  if (/rain|drizzle|shower/.test(c)) return 'rain';
  if (/fog|haze|smok|dust/.test(c)) return 'fog';
  if (c === 'cloudy' || c === 'mostlycloudy') return 'overcast';
  if (/partly/.test(c)) return 'partly';
  return 'clear';
}

/** Plain words for a condition: "Partly cloudy", "Light rain". */
export function condWords(cond: string | undefined): string {
  const named: Record<string, string> = { mostlyClear: 'Mostly clear', partlyCloudy: 'Partly cloudy', mostlyCloudy: 'Mostly cloudy', sunShowers: 'Sun and showers', sunFlurries: 'Sun and flurries', heavyRain: 'Heavy rain', heavySnow: 'Heavy snow', freezingRain: 'Freezing rain', freezingDrizzle: 'Freezing drizzle', blowingSnow: 'Blowing snow', blowingDust: 'Blowing dust', isolatedThunderstorms: 'Isolated storms', scatteredThunderstorms: 'Scattered storms', strongStorms: 'Strong storms', tropicalStorm: 'Tropical storm', wintryMix: 'Wintry mix', frigid: 'Bitterly cold' };
  if (!cond) return '';
  if (named[cond]) return named[cond];
  return cond.replace(/([A-Z])/g, ' $1').replace(/^./, (x) => x.toUpperCase()).trim();
}

/** Dawn and dusk are the hour either side of sunrise and sunset. */
export function periodOf(now: number, rise?: number, set?: number): Period {
  if (rise == null || set == null) { const h = new Date(now).getHours(); return h < 6 || h >= 19 ? 'night' : h < 8 ? 'dawn' : h >= 17 ? 'dusk' : 'day'; }
  const H = 3600e3;
  if (now < rise - 0.5 * H || now > set + 0.5 * H) return 'night';
  if (now < rise + H) return 'dawn';
  if (now > set - H) return 'dusk';
  return 'day';
}

// ── The moon ───────────────────────────────────────────────────────────────

const SYNODIC = 29.530588853;
const NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14);
/** How far through its month the moon is: 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter. */
export const moonAge = (ms: number) => { const d = (ms - NEW_MOON_MS) / 864e5; return ((d / SYNODIC) % 1 + 1) % 1; };
/** The share of the moon's face that is lit. */
export const moonLit = (age: number) => (1 - Math.cos(2 * Math.PI * age)) / 2;
export function moonWords(age: number): string {
  if (age < 0.034 || age > 0.966) return 'new moon';
  if (age < 0.216) return 'waxing crescent';
  if (age < 0.284) return 'first quarter';
  if (age < 0.466) return 'waxing gibbous';
  if (age < 0.534) return 'full moon';
  if (age < 0.716) return 'waning gibbous';
  if (age < 0.784) return 'last quarter';
  return 'waning crescent';
}
/**
 * The lit part of the moon as an SVG path, for a moon of radius r at (cx, cy), as seen from the northern half of the
 * world (lit on the right while waxing). Mirror it for the southern half.
 */
export function moonPath(age: number, cx: number, cy: number, r: number): string {
  const k = moonLit(age), waxing = age < 0.5, rx = Math.abs(1 - 2 * k) * r, top = `${cx} ${cy - r}`, bottom = `${cx} ${cy + r}`;
  // The bright limb: half the circle on the lit side. Then the terminator back to the top: an ellipse bulging toward
  // the lit side for a crescent (less than half lit), away from it for a gibbous moon.
  const limb = `M${top} A${r} ${r} 0 0 ${waxing ? 1 : 0} ${bottom}`;
  const crescent = k < 0.5;
  const sweep = waxing ? (crescent ? 0 : 1) : (crescent ? 1 : 0);
  return `${limb} A${rx.toFixed(2)} ${r} 0 0 ${sweep} ${top}Z`;
}

// ── For the rider ──────────────────────────────────────────────────────────

export const degText = (c: number, imperial: boolean) => `${Math.round(imperial ? c * 9 / 5 + 32 : c)}°`;
export const windText = (ms: number, imperial: boolean) => (imperial ? `${Math.round(ms * 2.23694)} mph` : `${Math.round(ms * 3.6)} km/h`);
const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
/** Where the wind comes from, as a compass point. */
export const fromText = (deg: number) => POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
export const hourText = (ms: number) => { const d = new Date(ms), h = d.getHours(); return `${h % 12 || 12}${h < 12 ? 'a' : 'p'}`; };

/** The first hour of rain or snow coming in the next 12, if there is one likely enough to mention. */
export function rainFrom(w: Weather, chance = 0.5): WxHour | undefined {
  const now = Date.now();
  return w.hours.filter((h) => h.t >= now - 1800e3).slice(0, 12).find((h) => h.rain >= chance);
}

/** One line for Home's tile: wind, and rain to come. */
export function windLine(w: Weather, imperial: boolean): string {
  const r = rainFrom(w);
  const nowWet = skyOf(w.now.cond) === 'rain' || skyOf(w.now.cond) === 'snow' || skyOf(w.now.cond) === 'storm';
  const wet = nowWet ? (() => { const dry = w.hours.find((h) => h.t > Date.now() && h.rain < 0.3); return dry ? `dry from ${hourText(dry.t)}` : 'wet all day'; })() : r ? `rain likely from ${hourText(r.t)}` : 'no rain in the next 12 hours';
  return `Wind ${fromText(w.now.windDeg)} ${windText(w.now.windMs, imperial)} · ${wet}`;
}

/** Whether to ask again: never asked, older than WX.everyMin, or the rider has moved WX.movedKm since. */
export function wantsFresh(w: Weather | undefined, lat: number, lon: number, now = Date.now(), riding = false): boolean {
  if (!w) return true;
  if (now - w.at > (riding ? WX.ridingEveryMin : WX.everyMin) * 60e3) return true;
  const k = Math.cos((lat * Math.PI) / 180), dx = (lon - w.lon) * 111.32 * k, dy = (lat - w.lat) * 110.57;
  return Math.hypot(dx, dy) > WX.movedKm;
}

/** The kept weather, read safely: anything damaged or missing its parts is treated as none. */
export function loadWeatherFrom(text: string | null): Weather | undefined {
  if (!text) return undefined;
  try { const w = JSON.parse(text) as Weather; return w && w.now && Array.isArray(w.hours) && Array.isArray(w.days) ? w : undefined; } catch { return undefined; }
}
