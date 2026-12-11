/**
 * Ready as a chooser (brief of 11 Dec, "the watch as the control", item 3). The watch's Ready shows one card to a
 * screen, turned with the crown; Start rides the card in view, and the phone loads it and starts, exactly as if it had
 * been chosen and started on the phone.
 *
 * The cards, in order: what the phone has loaded; today's workout from the calendar (if not the loaded one); Free ride;
 * the workouts Cockpit holds, most recently used first, up to twelve; the routes Cockpit holds, as free rides with that
 * route, most recently used first, up to twelve. Each carries what its card shows: a workout's shape (at most 16 bars)
 * and length, a route's outline (at most 24 points, on a 0 to 99 grid), distance and climb. Sent to the watch whenever it
 * changes while no ride is on, and only when the watch app is installed.
 */
import type { Workout } from '../cycling/engine/types';
import type { Route } from '../engine/route';

export const CARDS = { workouts: 12, routes: 12, shapeBars: 16, outlinePoints: 24 } as const;

export type CardKind = 'loaded' | 'today' | 'free' | 'workout' | 'route';
export interface CardRoute { id: string; n: string; m: number; asc: number; ol: number[] }
export interface WatchCard {
  id: string; t: CardKind; n: string;
  /** A workout's length (minutes) and shape: pairs of [share of the time, effort] in hundredths. */
  min?: number; sh?: number[];
  /** The route ridden with it, if any. */
  rt?: CardRoute;
}
export interface WatchCards {
  cards: WatchCard[];
  /** The routes the rider can add to a workout or to Free ride ("No route" comes first on the watch). */
  routes: Array<[string, string]>;
  /** The ride profiles, and the one in use (its name is shown only as the thing to tap). */
  prof: Array<[string, string]>; pid: string;
}

export interface HeldWorkout { id: string; workout: Workout; basis: 'power' | 'hr'; used?: number; added?: number }
export interface CardInput {
  loaded?: { workout?: { id: string; workout: Workout }; route?: Route };
  today?: { id: string; workout: Workout };
  workouts: HeldWorkout[];
  routes: Array<Route & { used?: number }>;
  profiles: Array<{ id: string; name: string }>;
  profileId: string;
  /** A workout's length (minutes) and shape, as the phone works them out. */
  shape: (w: Workout) => { mins: number; shape: Array<[number, number]> };
}

/** A route's outline on a 0 to 99 grid, north up, kept to its proportions; at most `n` points. */
export function outline(r: Pick<Route, 'lat' | 'lon'>, n: number = CARDS.outlinePoints): number[] {
  if (!r.lat.length) return [];
  const cos = Math.cos((r.lat[0] * Math.PI) / 180);
  const xs = r.lon.map((v) => v * cos), ys = r.lat;
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const span = Math.max(x1 - x0, y1 - y0) || 1;
  const step = Math.max(1, (r.lat.length - 1) / (n - 1));
  const out: number[] = [];
  for (let i = 0; i < n && Math.round(i * step) < r.lat.length; i++) {
    const j = Math.round(i * step);
    out.push(Math.round(((xs[j] - x0) / span) * 99), Math.round(((y1 - ys[j]) / span) * 99));
  }
  return out;
}

const cardRoute = (r: Route): CardRoute => ({ id: r.id, n: r.name, m: Math.round(r.length), asc: Math.round(r.ascent), ol: outline(r) });
const shapeOf = (i: CardInput, w: Workout) => {
  const s = i.shape(w);
  const bars = s.shape.length > CARDS.shapeBars ? merge(s.shape, CARDS.shapeBars) : s.shape;
  return { min: s.mins, sh: bars.flatMap(([a, b]) => [Math.round(a * 100), Math.round(b * 100)]) };
};
/** Fewer bars, each the time-weighted effort of those it replaces. */
function merge(shape: Array<[number, number]>, n: number): Array<[number, number]> {
  const per = Math.ceil(shape.length / n), out: Array<[number, number]> = [];
  for (let i = 0; i < shape.length; i += per) {
    const g = shape.slice(i, i + per), t = g.reduce((a, x) => a + x[0], 0);
    out.push([t, t ? g.reduce((a, x) => a + x[0] * x[1], 0) / t : 0]);
  }
  return out;
}

export function watchCards(i: CardInput): WatchCards {
  const cards: WatchCard[] = [];
  const lw = i.loaded?.workout, lr = i.loaded?.route;
  if (lw || lr) cards.push({ id: 'loaded', t: 'loaded', n: lw ? lw.workout.name : lr!.name, ...(lw ? shapeOf(i, lw.workout) : {}), ...(lr ? { rt: cardRoute(lr) } : {}) });
  if (i.today && i.today.id !== lw?.id && i.today.workout.id !== lw?.workout.id) cards.push({ id: 'today', t: 'today', n: i.today.workout.name, ...shapeOf(i, i.today.workout) });
  cards.push({ id: 'free', t: 'free', n: 'Free ride' });
  const recent = <T extends { used?: number; added?: number }>(a: T[]) => [...a].sort((x, y) => (y.used ?? 0) - (x.used ?? 0) || (y.added ?? 0) - (x.added ?? 0));
  for (const w of recent(i.workouts).slice(0, CARDS.workouts)) cards.push({ id: `w:${w.id}`, t: 'workout', n: w.workout.name, ...shapeOf(i, w.workout) });
  const routes = recent(i.routes).slice(0, CARDS.routes);
  for (const r of routes) cards.push({ id: `r:${r.id}`, t: 'route', n: r.name, rt: cardRoute(r) });
  return { cards, routes: routes.map((r) => [r.id, r.name]), prof: i.profiles.map((p) => [p.id, p.name]), pid: i.profileId };
}

/** What Start on a card loads before the ride starts: the workout (`null` for none, `undefined` to keep what is
 *  loaded) and the route (likewise). `route` is the rider's choice on the watch: a route's id, "-" for No route, or
 *  empty for the card's own (the loaded card keeps the phone's route; a route card its route; any other none). */
export function cardChoice(cardId: string, route: string, i: Pick<CardInput, 'today' | 'workouts'>): { workout?: HeldWorkout | { id: string; workout: Workout; basis?: 'power' | 'hr' } | null; route?: string | null } | undefined {
  const r = route === '-' ? null : route ? route : undefined;
  if (cardId === 'loaded') return { workout: undefined, route: r };
  // Any other card rides only what it shows: its own route, or the one added on the watch, or none.
  if (cardId === 'today') return i.today ? { workout: i.today, route: r ?? null } : undefined;
  if (cardId === 'free') return { workout: null, route: r ?? null };
  if (cardId.startsWith('w:')) { const w = i.workouts.find((x) => x.id === cardId.slice(2)); return w ? { workout: w, route: r ?? null } : undefined; }
  if (cardId.startsWith('r:')) return { workout: null, route: r === null ? null : r ?? cardId.slice(2) };
  return undefined;
}
