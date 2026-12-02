/** Power and heart-rate zones, and the colour each is drawn in. Nothing here is specific to any rider. */

/** Upper bound of each power zone as a share of FTP (the classic seven). The last zone has no upper bound. */
export const POWER_BOUNDS = [0.55, 0.75, 0.9, 1.05, 1.2, 1.5];
/** Upper bound of each heart-rate zone as a share of maximum heart rate (five zones). */
export const HR_BOUNDS = [0.6, 0.7, 0.8, 0.9];

export const POWER_ZONE_NAMES = ['Recovery', 'Endurance', 'Tempo', 'Threshold', 'VO2max', 'Anaerobic', 'Sprint'];
export const HR_ZONE_NAMES = ['Easy', 'Endurance', 'Tempo', 'Threshold', 'Maximum'];

/** Zone colours, one set per ground: bright on dark, deeper on white, so each stays readable. */
export const ZONE_COLOURS = {
  dark: ['#8a98b4', '#3B8FFF', '#2EE6A6', '#FFC53D', '#FF9636', '#FF4D6A', '#D17BFF'],
  light: ['#6b7689', '#0575F6', '#0a8f5f', '#b57a00', '#d95f00', '#c2183f', '#8a2fc9'],
};

/** Zone number from 1, or undefined when there is nothing to judge by. */
export function powerZone(watts: number | undefined, ftp: number): number | undefined {
  if (watts == null || !(ftp > 0)) return undefined;
  const r = watts / ftp;
  let z = 0;
  while (z < POWER_BOUNDS.length && r > POWER_BOUNDS[z]) z++;
  return z + 1;
}

export function hrZone(bpm: number | undefined, maxHr: number): number | undefined {
  if (bpm == null || !(maxHr > 0)) return undefined;
  const r = bpm / maxHr;
  let z = 0;
  while (z < HR_BOUNDS.length && r > HR_BOUNDS[z]) z++;
  return z + 1;
}

/** Power zones are seven and heart zones five: a heart zone is drawn in the colour of the matching effort. */
export const hrZoneColourIndex = (z: number) => [0, 1, 2, 4, 5][Math.max(0, Math.min(4, z - 1))];
