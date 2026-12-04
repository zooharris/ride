/**
 * Rides through the Antogo folder (3 Dec 2026, handoff briefs 2 and 3).
 *
 * A finished ride goes to every copy of Antogo as its recording file: the .fit Cockpit makes, written once into
 * `rides/<year>/`, named from its own contents as the platform names the files it puts there. Nothing else travels
 * with it; the platform works every number out from the recording.
 *
 * A ride the rider deletes on purpose, in either app, travels as an entry in `ridesRemoved` in the device files. The
 * entry names the ride by what it is (its file, its start and its length), since no id is the same everywhere.
 * Cockpit honours every standing entry: the ride goes from its list, and its file is never put in the folder again.
 * Trimming old detail to save space is not deleting and writes nothing.
 */
import type { RideRecord } from './engine/recorder';

export const RIDES_DIR = 'rides';

// ── Copied unchanged from the platform (src/data/folderRides.ts, `nameOf`, release of 3 Dec, build 418). ──────────
// scripts/drift.mjs checks it still matches, so that both apps give the same recording the same name.
/** A short fingerprint of a file's bytes (FNV-1a over its start, its end and its length): the same recording gives the same name on every device. */
export function nameOf(bytes: Uint8Array): string {
  let h = 0x811c9dc5;
  const mix = (b: number) => { h ^= b; h = Math.imul(h, 0x01000193); };
  const n = bytes.byteLength, edge = 16384;
  for (let i = 0; i < Math.min(n, edge); i++) mix(bytes[i]);
  for (let i = Math.max(edge, n - edge); i < n; i++) mix(bytes[i]);
  const fit = n >= 12 && bytes[8] === 0x2e && bytes[9] === 0x46 && bytes[10] === 0x49 && bytes[11] === 0x54;
  const gz = n >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  let ext = fit ? 'fit' : gz ? 'fit.gz' : 'bin';
  if (!fit && !gz) { const head = new TextDecoder().decode(bytes.subarray(0, 600)); ext = /<gpx/i.test(head) ? 'gpx' : /TrainingCenterDatabase/i.test(head) ? 'tcx' : 'bin'; }
  return `${n}-${(h >>> 0).toString(16).padStart(8, '0')}.${ext}`;
}
// ── end of the copy ─────────────────────────────────────────────────────────────────────────────────────────────

/** Where a ride's file goes: the year it started, by the rider's own clock. */
export const rideFilePath = (start: number, name: string) => `${RIDES_DIR}/${new Date(start).getFullYear()}/${name}`;

/** An activity the rider deleted on purpose, as the platform writes it in `ridesRemoved` (brief 3). */
export interface RideRemoval {
  k: string; at: string; back?: boolean;
  sport?: string; date?: string; startTime?: string; startUtc?: string;
  seconds?: number; elapsedSeconds?: number; movingSeconds?: number; distanceM?: number; name?: string;
  files?: string[];
}

/** Combine every file's entries by `k`, the later `at` standing. */
export function combineRemovals(lists: Array<RideRemoval[] | undefined>): Map<string, RideRemoval> {
  const out = new Map<string, RideRemoval>();
  for (const list of lists) for (const x of list ?? []) {
    if (!x || typeof x.k !== 'string' || typeof x.at !== 'string') continue;
    const was = out.get(x.k);
    if (!was || was.at < x.at) out.set(x.k, x);
  }
  return out;
}
/** The removals that stand: not taken back. */
export const standing = (all: Map<string, RideRemoval>): RideRemoval[] => [...all.values()].filter((x) => !x.back);

const pad = (x: number) => String(x).padStart(2, '0');
/** "YYYY-MM-DDTHH:MM:SS" by the rider's own clock, as the platform writes a start. */
export const localIso = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
const within = (a: number, b: number) => Math.abs(a - b) <= 0.1 * Math.max(a, b);

/**
 * Whether a removal names this ride. The platform's rule (`same` in its src/data/marks.ts, build 424), stricter than
 * its duplicate rule on purpose, since a wrong match deletes a different ride: the ride's file name among `files`
 * matches outright; otherwise the same kind, begun within two minutes (the exact start where the entry has one, else
 * its clock time), and lasting within a tenth, like with like: start to finish against start to finish, time moving
 * against time moving, or the length the platform counts for a ride (time moving) against the same.
 */
export function removalMatches(x: RideRemoval, ride: RideRecord & { folder?: string }): boolean {
  if (ride.folder && x.files?.includes(ride.folder)) return true;
  if (x.sport !== 'ride') return false;
  const began = x.startUtc ? Date.parse(x.startUtc) : x.startTime ? new Date(x.startTime.slice(0, 19)).getTime() : NaN;
  if (!Number.isFinite(began) || Math.abs(began - ride.start) > 120_000) return false;
  const m = ride.summary, counted = m.movSecs || m.secs;
  const pairs: Array<[number | undefined, number]> = [[x.elapsedSeconds, m.secs], [x.movingSeconds, m.movSecs], [x.seconds, counted]];
  return pairs.some(([theirs, mine]) => !!theirs && !!mine && within(theirs, mine));
}

/** The entry Cockpit writes when the rider deletes, on purpose, a ride that is in the folder. */
export function removalFor(ride: RideRecord, file: string, k = `cockpit-${ride.start}`, at = new Date().toISOString()): RideRemoval {
  const m = ride.summary;
  return {
    k, at, sport: 'ride', date: localIso(ride.start).slice(0, 10), startTime: localIso(ride.start), startUtc: new Date(ride.start).toISOString(),
    seconds: Math.round(m.movSecs), movingSeconds: Math.round(m.movSecs), elapsedSeconds: Math.round(m.secs), distanceM: Math.round(m.dist),
    name: ride.name ?? 'Antogo ride', files: [file],
  };
}
