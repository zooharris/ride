/** The turn line under the ride pages lights up within this distance of a turn (metres); the watch's turn band too. */
export const TURN_BAND_M = 400;

/** Whether the workout page shows the turn sign (Todd, 10 Dec): off the route or on the way to it, or a turn within its
 *  warning distance. Otherwise route information stays on the route and map pages. */
export function turnSignDue(phase: string, cueIn: number | undefined): boolean {
  return phase === 'off' || phase === 'toStart' || (cueIn != null && cueIn <= TURN_BAND_M);
}
