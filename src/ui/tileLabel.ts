/**
 * What a field is called on its tile: its full name where it has the row to itself, a shorter one where it shares the
 * row, so that no name is cut and no word is broken. The chooser always gives the full name.
 */
import { field, type FieldDef } from '../engine/fields';

/** The plainest short names, for a tile that shares its row. */
const TINY: Record<string, string> = { 'Time left in the workout': 'Workout left', 'Time left in the step': 'Step left', 'Power · 3 s': 'Power', 'Average power': 'Avg power', 'This climb: distance left': 'To the top', 'This climb: climbing left': 'Climb left', 'Gradient of the next 100 m': 'Grade ahead', 'This climb: time on it': 'On climb', 'This climb: climbed so far': 'Climbed', 'This climb: average gradient so far': 'Climb avg', 'Distance to the next climb': 'Next climb', 'Distance left on the route': 'Distance left', 'Time left on the route': 'Time left', 'Climbing left on the route': 'Climbing left', 'Arrival at the end of the route': 'Arrival', 'Distance to the next turn': 'Next turn in', 'Heart rate': 'HR', Cadence: 'Cad', Distance: 'Dist', Intensity: 'Int.', 'Training load': 'Load', 'Lap training load': 'Lap load', 'Lap maximum power': 'Max lap power', Descended: 'Descent', 'Seconds to the nearest vehicle': 'Car in', 'Distance to the nearest vehicle': 'Car distance', 'Weighted power': 'WP', 'Effective Power': 'EP', 'Effective Intensity': 'Eff. int.', 'Effective Load': 'Eff. load', 'Lap weighted power': 'Lap WP', 'Last lap weighted power': 'Last lap WP', 'Lap intensity': 'Lap int.', 'Lap Effective Power': 'Lap EP', 'Last lap Effective Power': 'Last lap EP', 'Lap Effective Intensity': 'Lap eff. int.', 'Lap Effective Load': 'Lap eff. load', 'Climbing rate': 'VAM', Climbed: 'Climb', 'Ride time': 'Time', 'Time of day': 'Clock', Gradient: 'Grade', Temperature: 'Temp', Headwind: 'Head', 'Feels like': 'Feels', 'Chance of rain': 'Rain', 'Power to weight': 'W/kg', Weight: 'Weight' };
/** A field's plainest short name, for a page's picture (board 194). */
export const tinyLabel = (id: string): string => { const f = field(id); return TINY[f.label] ?? f.short ?? f.label; };
const shorten = (label: string) => label.replace('Average', 'Avg').replace('Maximum', 'Max').replace(/heart rate/i, 'HR').replace('cadence', 'cad.').replace('% of max', '% max');

/** `across` is how many tiles share the row. */
export function tileLabel(f: Pick<FieldDef, 'id' | 'label'>, across: number): string {
  // Live power is always 3-second now, so its caption says only "Power" (Fable, stage 1 review); the chooser keeps the full name.
  const said = f.id === 'p3' ? 'Power' : across >= 3 || (across === 2 && f.label.length > 12) ? TINY[f.label] ?? shorten(f.label) : f.label;
  return said.replace(/ s$/, '\u00a0s');   // "Power · 5 s" never breaks before its s
}
