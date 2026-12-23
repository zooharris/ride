import type { FaultKind } from '../data/folder/store';
import type { FolderProblem, FolderState, Preview } from '../data/folderSync';
import { deviceWords } from '../data/deviceWords';

/** The words for each kind of thing a device holds, one and many. */
const THINGS: Record<string, [string, string]> = {
  profile: ['your numbers', 'your numbers'], settings: ['setting', 'settings'], workouts: ['workout', 'workouts'], planned: ['calendar entry', 'calendar entries'],
  dayNotes: ['day note', 'day notes'], plans: ['plan', 'plans'], activityEdits: ['correction to an activity', 'corrections to activities'], activities: ['activity', 'activities'],
};
/** "3 workouts, 12 calendar entries and your numbers", or "nothing". */
export function thingsWords(m: Record<string, number>): string {
  const parts = Object.entries(m).filter(([, n]) => n > 0).map(([k, n]) => (k === 'profile' ? THINGS.profile[0] : `${n} ${(THINGS[k] ?? [k, k])[n === 1 ? 0 : 1]}`));
  if (!parts.length) return 'nothing';
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** A fault with the folder, in plain words with what to do. */
export function faultWords(kind: FaultKind): string {
  switch (kind) {
    case 'permission': return 'Your Antogo folder could not be opened. This device needs your permission again. A browser asks each time it is opened, unless you tell it to remember. In the app for Mac, iPhone or iPad, choose your Antogo folder again.';
    case 'unwritable': return 'Your Antogo folder could not be written to. Check that its storage app is signed in and has room, and then try again.';
    case 'arriving': return 'Some of the files in your Antogo folder have not arrived on this device yet. Nothing is lost, and Antogo tries again by itself.';
    case 'unreadable': return 'A file in your Antogo folder could not be read. Nothing is lost, and Antogo tries again by itself.';
    default: return 'Your Antogo folder could not be reached. It may have been moved or renamed, its storage app may be signed out, or this device may be offline. Nothing is lost: this device keeps everything, and Antogo tries again by itself.';
  }
}

/** A file set aside in a round, in plain words. */
export function problemWords(p: FolderProblem): string {
  if (p.kind === 'conflict') return `Your storage service made a second copy of a device's file (“${p.file}”). Antogo has read both, so nothing is lost. You can delete that copy from your Antogo folder.`;
  // The file is named for the device it comes from, never by that device's code (10 Dec 2026).
  if (p.kind === 'arriving') return `A file from ${deviceWords({ id: p.device ?? p.file.replace(/\.json$/i, '') })} has not fully arrived on this device yet. It is read as soon as it has.`;
  return `“${p.file}” is not one of Antogo's files, and is left alone.`;
}

/** What joining would do, for the preview before a first combine. */
export function previewWords(p: Preview, device: string): { here: string; removed?: string; there: string } {
  const added = thingsWords(p.added), changed = thingsWords(p.changed);
  const here = added === 'nothing' && changed === 'nothing' ? `Nothing on ${device} would change.` : `On ${device}: ${added === 'nothing' ? '' : `${added} would be added`}${added !== 'nothing' && changed !== 'nothing' ? ', and ' : ''}${changed === 'nothing' ? '' : `${changed} would be replaced by a newer version`}.`;
  const removed = thingsWords(p.removed);
  return { here, ...(removed !== 'nothing' ? { removed: `${removed} deleted on another device would be removed here too.` } : {}), there: p.adds ? `${device.replace(/^t/, 'T')} holds things that your Antogo folder lacks; they would be written there for your other devices.` : `${device.replace(/^t/, 'T')} holds nothing that your Antogo folder lacks.` };
}

/** One line on how the folder stands, for the fold's summary and Today. */
export function folderLine(s: FolderState): { words: string; tone: 'ok' | 'warn' | 'bad' } {
  if (s.arriving?.length && !s.joined) return { words: 'Waiting for your other devices’ files to arrive', tone: 'warn' };
  if (s.waiting) return { words: 'Your Antogo folder holds your other devices’ data: your choice is needed', tone: 'warn' };
  if (s.held) return { words: 'Waiting for your say before removing things', tone: 'warn' };
  if (s.fault) return { words: s.fault.kind === 'permission' ? 'Your Antogo folder needs your permission again' : s.fault.kind === 'arriving' ? 'Connected · files still arriving' : 'Your Antogo folder could not be reached', tone: s.fault.kind === 'arriving' ? 'warn' : 'bad' };
  if (s.joined && s.last) return { words: `Connected · last combined ${new Date(s.last).toLocaleString()}`, tone: 'ok' };
  return { words: 'Your Antogo folder is chosen · first combine still to come', tone: 'warn' };
}

/** "2 minutes ago", "3 days ago". */
export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 90) return 'just now';
  const m = Math.round(s / 60); if (m < 90) return `${m} minutes ago`;
  const h = Math.round(m / 60); if (h < 36) return `${h} hours ago`;
  return `${Math.round(h / 24)} days ago`;
}
