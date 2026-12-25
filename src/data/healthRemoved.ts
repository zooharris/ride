import { getSetting } from './db';

/**
 * The rider's removal of everything read from Apple Health (24 Dec 2026): when it was made. It travels with the rider's
 * settings, as a deleted activity's record does, so that their other devices take the readings away too and nobody's
 * file in the Antogo folder brings them back. Never trimmed: a device that joins a year later must not bring them back.
 *
 * Each device writes beside its Apple Health readings in the folder which removal it had carried out by then. Readings
 * written without the removal in force here are from before it, and are not taken in; those of a device that carried it
 * out and has since been told to read again are.
 */
export const HEALTH_REMOVED = 'healthRemoved';
/** The removal this device has carried out, and the one it has emptied the folder's files for: this device's own. */
export const HEALTH_REMOVED_APPLIED = 'healthRemovedApplied';
export const HEALTH_REMOVED_FOLDER = 'healthRemovedFolder';
export const removedAt = async (): Promise<string | undefined> => (await getSetting<{ at?: string } | null>(HEALTH_REMOVED, null))?.at;
/** Whether Apple Health readings written with `stamp` beside them are from after the removal that stands. */
export const sinceRemoval = (stamp: unknown, removed: string | undefined): boolean => !removed || (typeof stamp === 'string' && stamp >= removed);
