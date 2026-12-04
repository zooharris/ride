/**
 * Radar told in four moments (Todd's choice of 4 Dec, boards 108 and 109): Spotted, Closing, Passing, Clear behind.
 * Each has its own colour, tone and words on the ride screens. This works out which moment it is from the vehicles the
 * radar reports, second by second; it is pure, so the same vehicles at the same times always give the same moments.
 * Every line it draws between one moment and the next is in RADAR, the one table.
 */

export interface RadarVehicle { id: number; dist: number; closing?: number; eta?: number }

export const RADAR = {
  /** The fuse's scale: from "now" to this many seconds. */
  scaleS: 20,
  /** A vehicle this few seconds away, or this near, is Closing; farther and slower, Spotted. */
  closingEtaS: 8, closingDistM: 60,
  /** Closing this fast (metres a second, about 27 mph faster than the rider) gets the sharper tone. */
  fastClosingMs: 12,
  /** A vehicle that leaves the radar's view having been this near, or this few seconds away, has passed the rider. */
  passedDistM: 40, passedEtaS: 4,
  /** How long the pulse of Passing and the sweep of Clear behind last. */
  passingMs: 1500, clearMs: 2000,
} as const;

export type Moment = 'none' | 'spotted' | 'closing' | 'passing' | 'clear';
export interface MomentState { moment: Moment; since: number; /** The nearest each vehicle came, by id, while it was in view. */ near: Record<number, { dist: number; eta?: number }> }
export const startMoments = (): MomentState => ({ moment: 'none', since: 0, near: {} });

const closingNow = (v: RadarVehicle[]) => v.some((x) => (x.eta != null && x.eta <= RADAR.closingEtaS) || x.dist <= RADAR.closingDistM);

/**
 * The next state, and the moment just entered (for its tone and words), if the moment changed. `now` in milliseconds.
 * Passing interrupts whatever else is showing, for its short pulse; the rest follow from the vehicles still in view.
 */
export function stepMoments(st: MomentState, vehicles: RadarVehicle[], now: number): { state: MomentState; entered?: Moment } {
  const near: MomentState['near'] = {};
  let passed = false;
  for (const v of vehicles) {
    const was = st.near[v.id];
    near[v.id] = { dist: Math.min(v.dist, was?.dist ?? Infinity), eta: v.eta == null ? was?.eta : Math.min(v.eta, was?.eta ?? Infinity) };
  }
  for (const [id, was] of Object.entries(st.near)) {
    if (near[Number(id)]) continue;
    if (was.dist <= RADAR.passedDistM || (was.eta != null && was.eta <= RADAR.passedEtaS)) passed = true;
  }
  const go = (moment: Moment): { state: MomentState; entered?: Moment } =>
    moment === st.moment ? { state: { ...st, near } } : { state: { moment, since: now, near }, entered: moment };

  if (passed) return { state: { moment: 'passing', since: now, near }, entered: 'passing' };
  // The pulse of Passing runs its time, unless another vehicle is already close.
  if (st.moment === 'passing' && now - st.since < RADAR.passingMs && !closingNow(vehicles)) return { state: { ...st, near } };
  if (vehicles.length) return go(closingNow(vehicles) ? 'closing' : 'spotted');
  // Nothing in view: Clear behind for its sweep, after anything that was shown; then nothing at all.
  if (st.moment === 'clear') return now - st.since < RADAR.clearMs ? { state: { ...st, near } } : go('none');
  if (st.moment === 'none') return { state: { ...st, near } };
  return go('clear');
}

/** Where the first vehicle sits on the fuse, 0 (now) to 1 (the far end of the scale). */
export const fuseShare = (eta: number | undefined) => (eta == null ? 1 : Math.max(0, Math.min(1, eta / RADAR.scaleS)));
