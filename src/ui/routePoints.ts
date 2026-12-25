/**
 * The points of an activity that have a position (22 Dec 2026). A recording can lack one for a while (no satellites at
 * the start, in a tunnel, or by the finish): such a second carries no number, and the map cannot place it. The route,
 * its start and finish and the marker that follows the charts are drawn only from the points that have one.
 */
export interface Positioned { lat: number; lng: number }
export const hasPosition = <T extends { lat?: number; lng?: number }>(s: T | null | undefined): s is T & Positioned =>
  !!s && Number.isFinite(s.lat) && Number.isFinite(s.lng) && !(s.lat === 0 && s.lng === 0);
/** `i` is the point's place among the samples, so the map and the charts speak of the same moment. */
export const routePoints = (samples: Array<{ lat?: number; lng?: number }>): Array<Positioned & { i: number }> =>
  samples.flatMap((s, i) => (hasPosition(s) ? [{ i, lat: s.lat, lng: s.lng }] : []));
