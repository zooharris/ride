import { db } from '../data/db';
import { deviceVia, type DeviceVia } from '../data/devicesync';
import { folderState } from '../data/folderSync';
import { nameOf } from '../data/folderRides';
import type { Ride } from '../engine/types';

/** What stays when an activity is deleted, and where (24 Dec 2026), for the question before it. `file`: its file in the Antogo folder, and the part of the folder it is in. */
export function staysWords(via: DeviceVia, file?: { name: string; dir: string }, health = false): string {
  const record = via === 'folder' ? ' and in your Antogo folder' : via === 'note' ? ' and in the private note in your Intervals.icu calendar' : '';
  return [
    ...(health ? ['The workout stays in the Health app.'] : []),
    ...(via === 'folder' && file ? [`Its file stays in “${file.dir}” in your Antogo folder, and Antogo does not take it in again. To remove the file too, delete it there yourself. Its name is ${file.name}, unless it was put there under another name.`] : []),
    `A record of the deletion stays with Antogo’s data on this device${record}, so that the activity does not come back. It holds the activity’s name, kind, date, start time, length and distance. A backup file you have already made still holds the activity.`,
  ].join('\n\n');
}

export async function whatStays(r: Ride): Promise<string> {
  const way = await deviceVia(), via: DeviceVia = way === 'folder' ? ((await folderState()).joined ? 'folder' : 'off') : way === 'note' && !(await db.settings.get('intervals'))?.value ? 'off' : way;
  const f = via === 'folder' ? await db.files.get(r.id) : undefined;
  return staysWords(via, f?.status === 'kept' && f.bytes ? { name: nameOf(f.bytes), dir: r.health ? 'health' : 'rides' } : undefined, !!r.health);
}
