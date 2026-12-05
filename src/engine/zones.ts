/** Power and heart-rate zones, and the colour each is drawn in. Nothing here is specific to any rider. */

/** Upper bound of each power zone as a share of FTP (the classic seven). The last zone has no upper bound. */
export const POWER_BOUNDS = [0.55, 0.75, 0.9, 1.05, 1.2, 1.5];
/** Upper bound of each heart-rate zone as a share of maximum heart rate (five zones). */
/**
 * Heart-rate zones are seven, as in Antogo, and are set from the threshold heart rate: these are the tops of
 * zones one to six as shares of it (Cycling's own ladder). As shares of maximum heart rate they depend on the rider's
 * threshold, so the hub supplies them (setOwnZones); these stand in for a threshold at nine tenths of maximum.
 */
export const HR_LADDER = [0.82, 0.89, 0.94, 1.0, 1.06, 1.1];
export const HR_BOUNDS = HR_LADDER.map((f) => f * 0.9);

export const POWER_ZONE_NAMES = ['Recovery', 'Endurance', 'Tempo', 'Threshold', 'VO2max', 'Anaerobic', 'Sprint'];
export const HR_ZONE_NAMES = ['Recovery', 'Endurance', 'Tempo', 'Threshold', 'VO2max', 'Anaerobic', 'Neuromuscular'];

/** Zone colours, one set per ground: bright on dark, deeper on white, so each stays readable. */
export const ZONE_COLOURS = {
  dark: ['#d3dcec', '#3B8FFF', '#2EE6A6', '#FFC53D', '#FF9636', '#FF4D6A', '#D17BFF'],
  light: ['#3e4757', '#0057d8', '#007a4d', '#8f6100', '#c04f00', '#b3002d', '#7a1fc0'],
  /** Red night: no color can be spared for zones, so they climb from dim red to bright red, and the zone number says which. */
  red: ['#7a241d', '#8f2a22', '#a32e26', '#b8342a', '#d03b30', '#ff4a3d', '#ff7466'],
};
/** The zone colors for a look. */
export const zoneColoursFor = (theme: string): string[] => (theme === 'day' ? ZONE_COLOURS.light : theme === 'red' ? ZONE_COLOURS.red : ZONE_COLOURS.dark);

/**
 * The rider's own zone tables, when they come from Antogo: the top of each zone but the last, as a share of FTP
 * and of maximum heart rate.
 */
let own: { power?: number[]; hr?: number[] } = {};
export function setOwnZones(z: { power?: number[]; hr?: number[] }): void { own = z; }
export const powerBounds = (): number[] => own.power ?? POWER_BOUNDS;
export const hrBounds = (): number[] => own.hr ?? HR_BOUNDS;

/** Zone number from 1, or undefined when there is nothing to judge by. */
export function powerZone(watts: number | undefined, ftp: number): number | undefined {
  if (watts == null || !(ftp > 0)) return undefined;
  const r = watts / ftp;
  let z = 0;
  const b = powerBounds();
  while (z < b.length && r > b[z]) z++;
  return z + 1;
}

export function hrZone(bpm: number | undefined, maxHr: number): number | undefined {
  if (bpm == null || !(maxHr > 0)) return undefined;
  const r = bpm / maxHr;
  let z = 0;
  const b = hrBounds();
  while (z < b.length && r > b[z]) z++;
  return z + 1;
}

/** Power zones and heart-rate zones are both seven: a heart-rate zone is drawn in the colour of the same-numbered effort. */
export const hrZoneColourIndex = (z: number) => Math.max(0, Math.min(6, z - 1));
