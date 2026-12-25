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
  /** "Now" comes this many seconds before the car is predicted to reach the rider (Todd's choice, 14 Dec), and the
   *  countdown counts down to it: 3, 2, 1, Now, evenly spaced. */
  nowLeadS: 2,
  /** How far the radar sits behind the rider (metres): the countdown counts to the rider, not to the radar. */
  radarBehindRiderM: 1,
  /** With a car in view and no report of vehicles for longer than this, the radar is lost, connected or not (24 Dec). It
   *  reports about ten times a second; the longest pause in a real unit's recording is 0.73 of a second. */
  silentMs: 1500,
} as const;

/** The countdown's number for a car this many seconds from the rider: whole seconds until "Now", never under 1;
 *  undefined once it is time for "Now". */
export function countdown(eta: number | undefined): number | undefined {
  if (eta == null) return undefined;
  const left = eta - RADAR.nowLeadS;
  return left <= 0 ? undefined : Math.max(1, Math.ceil(left - 1e-9));
}
/** Whether it is time for "Now" for a car this many seconds from the rider. */
export const nowDue = (eta: number | undefined) => eta != null && eta - RADAR.nowLeadS <= 0;

/** 'lost': Cockpit has stopped hearing from the radar, so it does not know what is behind. It is never 'clear', which
 *  only follows a report from the radar that no vehicle remains. */
export type Moment = 'none' | 'spotted' | 'closing' | 'passing' | 'clear' | 'lost';
export interface MomentState { moment: Moment; since: number; /** The nearest each vehicle came, by id, while it was in view. */ near: Record<number, { dist: number; eta?: number }>;
  /** The vehicles that have had their "Now", by id: each gets it once. */ nowed?: Record<number, true> }
export const startMoments = (): MomentState => ({ moment: 'none', since: 0, near: {}, nowed: {} });
/** The radar has gone or fallen silent: from any moment straight to 'lost', with nothing remembered of the cars. */
export const lostMoments = (now: number): MomentState => ({ ...startMoments(), moment: 'lost', since: now });
export const isCarMoment = (m: Moment): boolean => m === 'spotted' || m === 'closing' || m === 'passing';

const closingNow = (v: RadarVehicle[]) => v.some((x) => (x.eta != null && x.eta <= RADAR.closingEtaS) || x.dist <= RADAR.closingDistM);

/**
 * The next state, and the moment just entered (for its tone and words), if the moment changed. `now` in milliseconds.
 * `vehicles` is what the radar last reported: never call this with an empty list because the radar has gone (lostMoments).
 * Passing interrupts whatever else is showing, for its short pulse; the rest follow from the vehicles still in view.
 */
export function stepMoments(st: MomentState, vehicles: RadarVehicle[], now: number): { state: MomentState; entered?: Moment } {
  const near: MomentState['near'] = {};
  const nowed: Record<number, true> = {};
  let passed = false;
  for (const v of vehicles) {
    const was = st.near[v.id];
    near[v.id] = { dist: Math.min(v.dist, was?.dist ?? Infinity), eta: v.eta == null ? was?.eta : Math.min(v.eta, was?.eta ?? Infinity) };
    if (st.nowed?.[v.id]) nowed[v.id] = true;
    // "Now" comes from the countdown: nowLeadS before the car reaches the rider (14 Dec). A car that turns off or drops
    // back before then never gets it.
    else if (nowDue(v.eta)) { nowed[v.id] = true; passed = true; }
  }
  for (const [id, was] of Object.entries(st.near)) {
    if (near[Number(id)] || st.nowed?.[Number(id)]) continue;
    // Only where the closing speed was never known (and so there was no countdown) does leaving the view close by count.
    if (was.eta == null && was.dist <= RADAR.passedDistM) passed = true;
  }
  const go = (moment: Moment): { state: MomentState; entered?: Moment } =>
    moment === st.moment ? { state: { ...st, near, nowed } } : { state: { moment, since: now, near, nowed }, entered: moment };

  if (passed) return { state: { moment: 'passing', since: now, near, nowed }, entered: 'passing' };
  // The vehicles still to come: those that have not had their "Now".
  const rest = vehicles.filter((v) => !nowed[v.id]);
  // Passing holds for its pulse, and while the car that had its "Now" is still going by, unless another is already close.
  const going = vehicles.length > rest.length;
  if (st.moment === 'passing' && (now - st.since < RADAR.passingMs || going) && !closingNow(rest)) return { state: { ...st, near, nowed } };
  if (rest.length) return go(closingNow(rest) ? 'closing' : 'spotted');
  // Nothing in view: Clear behind for its sweep, after anything that was shown; then nothing at all.
  if (st.moment === 'clear') return now - st.since < RADAR.clearMs ? { state: { ...st, near, nowed } } : go('none');
  // Heard again after being lost, with nothing behind: the notice goes, and nothing is announced.
  if (st.moment === 'lost') return go('none');
  if (st.moment === 'none') return { state: { ...st, near, nowed } };
  return go('clear');
}

/** Where the first vehicle sits on the fuse, 0 ("Now") to 1 (the far end of the scale). */
export const fuseShare = (eta: number | undefined) => (eta == null ? 1 : Math.max(0, Math.min(1, (eta - RADAR.nowLeadS) / RADAR.scaleS)));

/** The radar's tones, one table (addendum of 14 Dec: "Now" gets its own tone and no spoken word). Each note: pitch
 *  (Hz), when it starts and how long it lasts (seconds), and how loud (0 to 1). Closing has a sharper form for a fast car. */
export const RADAR_TONES = {
  spotted: [[660, 0, 0.28, 0.25]],
  closing: [[880, 0, 0.14, 0.5], [880, 0.18, 0.14, 0.5]],
  closingFast: [[1175, 0, 0.14, 0.5], [1175, 0.18, 0.14, 0.5], [1175, 0.36, 0.14, 0.5]],
  /** "Now": one short, bright falling pair, unlike any other. */
  now: [[1568, 0, 0.09, 0.65], [1047, 0.1, 0.16, 0.65]],
  clear: [[523, 0, 0.14, 0.35], [659, 0.15, 0.14, 0.35], [784, 0.3, 0.24, 0.35]],
} as const satisfies Record<string, ReadonlyArray<readonly [number, number, number, number]>>;
