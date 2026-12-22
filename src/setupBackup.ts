/**
 * Cockpit's own setup, backed up into the Antogo folder (Todd's decision of 2 Dec, built 4 Dec): pages, ride profiles,
 * display and sound choices, light sets and Di2 buttons. One small file per phone, `cockpit/setup-<device>.json`, so a
 * new phone joining the folder can restore it. Bluetooth pairings stay on each phone (they cannot move between phones),
 * and so do the rider's numbers (they come from Antogo or are set by hand).
 * The platform leaves the `cockpit` folder alone (the running note asks it to).
 */
import { readSaver, type Settings } from './settings';

export const SETUP_DIR = 'cockpit';
export const SETUP_APP = 'Antogo Cockpit setup';
/** What travels: everything about how Cockpit looks, sounds and is laid out, and nothing about the rider or the phone. */
export const SETUP_KEYS = [
  'metrics', 'pages', 'profiles', 'profileId', 'finish', 'theme', 'units', 'autoPause', 'dimAfter', 'keepAwake', 'saver', 'mapUp', 'map3d',
  'radarSound', 'radarVoice', 'radarLook', 'routeVoice', 'routeTones', 'climbAlert', 'climbCount', 'climbShow', 'workoutAt', 'workoutSound', 'workoutGauge',
  'stepStart', 'suggest', 'di2Jobs', 'lightSets', 'detailMonths', 'autoLook', 'rainAlert',
] as const;

export interface SetupFile { app: typeof SETUP_APP; schema: 1; device: string; deviceName: string; savedAt: string; setup: Partial<Settings> }

export const setupPath = (device: string) => `${SETUP_DIR}/setup-${device}.json`;
export function setupOf(s: Settings): Partial<Settings> {
  const out: Record<string, unknown> = {};
  for (const k of SETUP_KEYS) if ((s as unknown as Record<string, unknown>)[k] !== undefined) out[k] = (s as unknown as Record<string, unknown>)[k];
  return out as Partial<Settings>;
}
/** The file's text, without the time (so an unchanged setup is not written again). */
export const setupBody = (device: string, deviceName: string, s: Settings) => JSON.stringify({ app: SETUP_APP, schema: 1, device, deviceName, setup: setupOf(s) });
export function readSetup(text: string | null): SetupFile | undefined {
  if (!text) return undefined;
  try { const f = JSON.parse(text) as SetupFile; return f && f.app === SETUP_APP && f.schema === 1 && f.setup && Array.isArray(f.setup.pages) ? f : undefined; } catch { return undefined; }
}
/** A setup restored onto this phone: only the keys that travel are taken. */
export function withSetup(f: SetupFile): Partial<Settings> {
  const change: Record<string, unknown> = {};
  for (const k of SETUP_KEYS) if ((f.setup as Record<string, unknown>)[k] !== undefined) change[k] = (f.setup as Record<string, unknown>)[k];
  // A setup backed up before the rider had the say over the battery saver may carry 'auto': it is restored as off.
  if (change.saver !== undefined) change.saver = readSaver(change.saver);
  return change as Partial<Settings>;
}
