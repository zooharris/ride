/**
 * TEMPORARY: Build 2, Stage B (from 23 Dec 2026). The Library's rides are being rewritten by hand in the new form, every
 * target a range as wide as its kind of effort needs (library/guard says exactly what). Until a ride is rewritten it is
 * stored in its old form, single numbers and narrow ranges included, and is shown as ranges about the same middles
 * (engine/ranges rideVersion), so nothing a rider sees is a single number meanwhile.
 *
 * As a ride is rewritten, its id is added here, and the guard then FAILS on anything it breaks instead of reporting it.
 * When every ride is done, set ALL_REWRITTEN to true; then delete this file, and in guard.test.ts hold every ride to it.
 */
export const REWRITTEN: ReadonlySet<string> = new Set<string>([]);
export const ALL_REWRITTEN = false;
export const isRewritten = (id: string): boolean => ALL_REWRITTEN || REWRITTEN.has(id);
