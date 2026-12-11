import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, setSetting, untracked } from './db';
import { DEVICE_VIA, localDoc, mergeRemote } from './devicesync';
import { MemoryFolder } from './folder/store';
import { folderRound } from './folderSync';
import { addDays, today } from '../engine/load';
import type { PlannedWorkout } from '../engine/types';

/**
 * A session moved off a day that has passed (9 Dec 2026, reported from the Mac app): sessions a rider could not do
 * yesterday, moved to today on one device, never reached the others, and went back to yesterday at the next Sync.
 *
 * The cause: every device marks the sessions of a day gone by as missed when it opens or syncs, and that mark was
 * stamped as a change made just then. A device opened after the move, before the moved copy had reached it, marked
 * yesterday's copy missed with a later stamp than the rider's move, so its copy won everywhere: the later change wins.
 *
 * Acted out as devices sharing one folder, each "device" being the whole of the app's store put away and brought back.
 */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
type Dump = Record<string, unknown[]>;
const NAMES = ['profile', 'settings', 'workouts', 'planned', 'dayNotes', 'plans', 'activityEdits', 'tombstones'];
const devices = new Map<string, Dump>();
let on = '';
async function put(): Promise<void> { const d: Dump = {}; for (const n of NAMES) d[n] = await db.table(n).toArray(); devices.set(on, d); }
async function at(name: string): Promise<void> {
  if (on) await put();
  await db.delete(); await db.open();
  const d = devices.get(name);
  if (d) await untracked(async () => { for (const n of NAMES) await db.table(n).bulkPut(d[n] as never[]); });
  else { await setSetting('deviceId', `${name}-aaaa`); await setSetting(DEVICE_VIA, 'folder'); }
  on = name;
}
const wait = (ms = 6) => new Promise((r) => setTimeout(r, ms));
const yesterday = () => addDays(today(), -1);
const ride = { id: 'w-ride', name: 'Endurance 1:30', kind: 'ride', setting: 'any', blocks: [], family: 'endurance', source: 'generated', bases: ['power'] } as never;
const lift = { id: 'w-lift', name: 'Strength A', kind: 'strength', setting: 'any', blocks: [], family: 'strength', source: 'generated', bases: ['power'] } as never;
const session = (id: string, date: string, workoutId: string, over: Partial<PlannedWorkout> = {}): PlannedWorkout => ({ id, date, workoutId, basis: 'power', status: 'planned', ...over });
const where = async (id: string) => { const p = await db.planned.get(id); return p ? `${p.date === today() ? 'today' : p.date === yesterday() ? 'yesterday' : p.date}:${p.status}` : 'gone'; };

let folder: MemoryFolder;
beforeEach(async () => { devices.clear(); on = ''; folder = new MemoryFolder(); });

/** The Mac with a plan's two sessions yesterday and a hand-added one, all in step with the iPhone and the iPad. */
async function inStep(): Promise<void> {
  await at('Mac');
  await db.workouts.bulkPut([ride, lift]);
  await db.planned.bulkPut([
    session('s-ride', yesterday(), 'w-ride', { planId: 'p1', planName: 'Base' }),
    session('s-lift', yesterday(), 'w-lift', { planId: 'p1', planName: 'Base' }),
    session('s-hand', yesterday(), 'w-ride'),
  ]);
  await folderRound(folder);
  for (const d of ['iPhone', 'iPad']) { await at(d); await folderRound(folder, { join: true }); }
  await at('Mac'); await folderRound(folder);
}

/** A device opening: the day's re-check (yesterday's sessions still to do are marked missed), then its round. */
async function opens(name: string, opts: { roundFirst?: boolean } = {}): Promise<void> {
  const { recheckMatches } = await import('../sync/syncService');
  await at(name);
  if (opts.roundFirst) await folderRound(folder);
  await recheckMatches();
  await folderRound(folder);
}
const move = async (id: string, to: string) => {
  const { movePlanned } = await import('../ui/planService');
  await movePlanned((await db.planned.get(id))!, to);
};

describe('sessions moved off a day that has passed', () => {
  it('moved to today on the Mac: reach the iPhone, and stay today after Sync and after every device opens', async () => {
    await inStep();
    await wait();
    // The Mac opens today: yesterday's sessions are missed; the rider moves them to today.
    await opens('Mac');
    expect(await where('s-ride')).toBe('yesterday:missed');
    await wait();
    for (const id of ['s-ride', 's-lift', 's-hand']) await move(id, today());
    await folderRound(folder);
    await wait();
    // The iPhone opens later; the re-check runs before the folder has handed it the Mac's moved copies.
    await opens('iPhone');
    for (const id of ['s-ride', 's-lift', 's-hand']) expect(`${id} ${await where(id)}`).toBe(`${id} today:planned`);
    // Sync on the Mac.
    await wait();
    await opens('Mac');
    for (const id of ['s-ride', 's-lift', 's-hand']) expect(`${id} ${await where(id)}`).toBe(`${id} today:planned`);
    // The iPad, last opened yesterday, opens; then every device again, twice over.
    await wait();
    await opens('iPad');
    for (let i = 0; i < 2; i++) for (const d of ['Mac', 'iPhone', 'iPad']) { await wait(); await opens(d); }
    for (const d of ['Mac', 'iPhone', 'iPad']) {
      await at(d);
      for (const id of ['s-ride', 's-lift', 's-hand']) expect(`${d} ${id} ${await where(id)}`).toBe(`${d} ${id} today:planned`);
      // Once each: nothing left behind on yesterday, nothing doubled.
      expect((await db.planned.toArray()).map((p) => p.date).sort()).toEqual([today(), today(), today()]);
    }
  });

  it('the same when the iPhone has heard of the move before its re-check (this always worked)', async () => {
    await inStep();
    await wait();
    await opens('Mac');
    await wait();
    await move('s-ride', today());
    await folderRound(folder);
    await wait();
    await opens('iPhone', { roundFirst: true });
    expect(await where('s-ride')).toBe('today:planned');
    await opens('Mac');
    expect(await where('s-ride')).toBe('today:planned');
  });

  it('moved to a later day, and between two later days, on one device while the other was not open', async () => {
    await inStep();
    await at('Mac');
    await db.planned.put(session('s-next', addDays(today(), 2), 'w-ride'));
    await folderRound(folder);
    await opens('iPhone');
    await wait();
    await opens('Mac');
    await move('s-ride', addDays(today(), 3));
    await move('s-next', addDays(today(), 4));
    await folderRound(folder);
    await wait();
    await opens('iPhone');
    expect(await where('s-ride')).toBe(`${addDays(today(), 3)}:planned`);
    expect(await where('s-next')).toBe(`${addDays(today(), 4)}:planned`);
    await opens('Mac');
    expect(await where('s-ride')).toBe(`${addDays(today(), 3)}:planned`);
  });

  it('moved on the iPhone while the Mac was away, after the Mac had moved it: the later move wins, once', async () => {
    await inStep();
    await wait();
    await opens('Mac');
    await move('s-ride', today());
    await folderRound(folder);
    await wait();
    // The iPhone has not heard of the Mac's move; the rider moves the same session to tomorrow there.
    await at('iPhone');
    const { recheckMatches } = await import('../sync/syncService');
    await recheckMatches();
    await wait();
    await move('s-ride', addDays(today(), 1));
    await folderRound(folder);
    await opens('Mac');
    expect(await where('s-ride')).toBe(`${addDays(today(), 1)}:planned`);
    expect((await db.planned.toArray()).filter((p) => p.id === 's-ride')).toHaveLength(1);
    await opens('iPhone');
    expect(await where('s-ride')).toBe(`${addDays(today(), 1)}:planned`);
  });

  it('moved and then removed: gone everywhere, and not brought back by a device that marked it missed', async () => {
    await inStep();
    await wait();
    await opens('Mac');
    await move('s-ride', today());
    await wait();
    await db.planned.delete('s-ride');
    await folderRound(folder);
    await wait();
    await opens('iPhone');
    expect(await where('s-ride')).toBe('gone');
    await opens('Mac');
    expect(await where('s-ride')).toBe('gone');
  });

  it('a device on an older build, which stamps its missed mark, does not take the move back', async () => {
    await inStep();
    await wait();
    await opens('Mac');
    await wait();
    await move('s-ride', today());
    await folderRound(folder);
    await wait();
    // The iPhone on an older build: it marks yesterday's copy missed as a change made now, before it sees the move.
    await at('iPhone');
    await db.planned.update('s-ride', { status: 'missed', updatedAt: new Date().toISOString() });
    await folder.write('devices/iPhone-aaaa.json', JSON.stringify(await localDoc()));
    await wait();
    // This build keeps the move against it.
    await opens('Mac');
    expect(await where('s-ride')).toBe('today:planned');
    // And the older build takes the move once this build's copy is the later one: the Mac writes it again here,
    // stamped after the older build's mark, so the older device, which goes by the later stamp, takes it.
    const mac = JSON.parse(folder.files.get('devices/Mac-aaaa.json')!) as { planned: PlannedWorkout[] };
    const iphone = JSON.parse(folder.files.get('devices/iPhone-aaaa.json')!) as { planned: PlannedWorkout[] };
    const m = mac.planned.find((p) => p.id === 's-ride')!, i = iphone.planned.find((p) => p.id === 's-ride')!;
    expect(i.status).toBe('missed');
    expect(m.date).toBe(today());
    expect(Date.parse(m.updatedAt!)).toBeGreaterThan(Date.parse(i.updatedAt!));
    // Acted out as the older build would: it takes whichever copy is stamped later.
    await at('iPhone');
    await untracked(() => db.planned.put(m));
    expect(await where('s-ride')).toBe('today:planned');
    await folderRound(folder);
    await opens('Mac');
    expect(await where('s-ride')).toBe('today:planned');
  });

  it('the note in Intervals.icu (the same combining) keeps the move too', async () => {
    await inStep();
    await wait();
    await opens('Mac');
    await wait();
    await move('s-ride', today());
    const fromMac = await localDoc();
    await wait();
    await at('iPhone');
    const { recheckMatches } = await import('../sync/syncService');
    await recheckMatches();
    await mergeRemote(fromMac);
    expect(await where('s-ride')).toBe('today:planned');
  });

  it('the plan, put on the calendar again from today, keeps the moved sessions and adds nothing on their days', async () => {
    const { applyPlan, putPlan } = await import('../ui/planService');
    const { loadAppData } = await import('../ui/store');
    await inStep();
    await at('Mac');
    await db.profile.put({ id: 'me', ftp: 200, basis: 'power' } as never);
    await putPlan({ id: 'p1', name: 'Base', goal: { kind: 'general', weeks: 8 }, availability: {}, masters: false, start: addDays(today(), -7), goalDate: addDays(today(), 50), requiredCtl: 60, projection: [] } as never);
    await wait();
    await opens('Mac');
    await move('s-ride', today());
    await move('s-lift', today());
    // The re-check's plan has its own ride and strength today, as it would have before the rider moved anything.
    const other = (kind: string, name: string) => ({ id: `w-${name}`, name, kind, setting: 'any', blocks: [], family: 'x', source: 'generated', bases: ['power'] }) as never;
    const plan = { weeks: [{ start: today(), label: 'Week 2', sessions: [{ date: today(), kind: 'ride', workout: other('ride', 'Tempo'), reason: 'r' }, { date: today(), kind: 'strength', workout: other('strength', 'Strength B'), reason: 'r' }] }], goalDate: addDays(today(), 50), requiredCtl: 60, projection: [], qualityScores: {} } as never;
    await applyPlan(await loadAppData(), plan, { kind: 'general', weeks: 8 } as never, {} as never, false, undefined, { planId: 'p1' });
    const all = (await db.planned.toArray()).map((p) => `${p.id}@${p.date === today() ? 'today' : p.date}`).sort();
    expect(all).toEqual(['s-hand@' + yesterday(), 's-lift@today', 's-ride@today']);
    await folderRound(folder);
    await opens('iPhone');
    expect(await where('s-ride')).toBe('today:planned');
    expect(await where('s-lift')).toBe('today:planned');
  });

  it('yesterday\'s session changed on the Mac, or done late there, is not taken back by a device opened later', async () => {
    const { replacePlanned } = await import('../ui/planService');
    await inStep();
    await wait();
    await opens('Mac');
    await wait();
    await replacePlanned((await db.planned.get('s-hand'))!, { id: 'w-hills', name: 'Hills', kind: 'ride', bases: ['power'], source: 'mine' } as never, 'power');
    await db.planned.update('s-lift', { status: 'completed', rpe: 6, loggedSeconds: 1800 });
    await folderRound(folder);
    await wait();
    await opens('iPhone');
    expect((await db.planned.get('s-hand'))?.workoutId).toBe('w-hills');
    expect(await where('s-lift')).toBe('yesterday:completed');
    await opens('Mac');
    expect((await db.planned.get('s-hand'))?.workoutId).toBe('w-hills');
    expect(await where('s-lift')).toBe('yesterday:completed');
  });

  it('a workout replaced on yesterday\'s session stands against a device on an older build that marks its copy missed (10 Dec 2026)', async () => {
    const { replacePlanned } = await import('../ui/planService');
    await inStep();
    await wait();
    await opens('Mac');
    await wait();
    await replacePlanned((await db.planned.get('s-hand'))!, { id: 'w-hills', name: 'Hills', kind: 'ride', bases: ['power'], source: 'mine' } as never, 'power');
    expect((await db.planned.get('s-hand'))!.replacedAt).toBeTruthy();
    await folderRound(folder);
    await wait();
    // The iPhone on a build from before 9 Dec: it marks yesterday's copy missed as a change made now, before it hears of the replacement.
    await at('iPhone');
    await db.planned.update('s-hand', { status: 'missed', updatedAt: new Date().toISOString() });
    await folder.write('devices/iPhone-aaaa.json', JSON.stringify(await localDoc()));
    await wait();
    await opens('Mac');
    expect((await db.planned.get('s-hand'))?.workoutId).toBe('w-hills');
    // Written again, stamped after the older build's mark, so the older build, which goes only by the later stamp, takes it.
    const mac = JSON.parse(folder.files.get('devices/Mac-aaaa.json')!) as { planned: PlannedWorkout[] };
    const iphone = JSON.parse(folder.files.get('devices/iPhone-aaaa.json')!) as { planned: PlannedWorkout[] };
    const m = mac.planned.find((p) => p.id === 's-hand')!, i = iphone.planned.find((p) => p.id === 's-hand')!;
    expect(i.workoutId).toBe('w-ride');
    expect(m.workoutId).toBe('w-hills');
    expect(Date.parse(m.updatedAt!)).toBeGreaterThan(Date.parse(i.updatedAt!));
    await at('iPhone');
    await untracked(() => db.planned.put(m));
    await folderRound(folder);
    await opens('Mac');
    expect((await db.planned.get('s-hand'))?.workoutId).toBe('w-hills');
    // And a device on this build, opened after both, keeps the replacement too.
    await opens('iPad');
    expect((await db.planned.get('s-hand'))?.workoutId).toBe('w-hills');
  });

  it('a replacement wins only over a copy that differs from it by the replacement (and a move it has not heard of) and a missed mark', async () => {
    const { replaceWins } = await import('./devicesync');
    const base = session('x', yesterday(), 'w-ride', { status: 'missed', updatedAt: '2026-12-09T12:00:00Z' });
    const replaced = session('x', yesterday(), 'w-hills', { replacedAt: '2026-12-09T10:00:00Z', userEdited: true, updatedAt: '2026-12-09T10:00:00Z' });
    expect(replaceWins(replaced, base)).toBe('mine');
    expect(replaceWins(base, replaced)).toBe('remote');
    // Replaced and moved, against a copy that heard of neither.
    const both = { ...replaced, date: today(), movedFrom: yesterday(), movedAt: '2026-12-09T10:30:00Z' };
    expect(replaceWins(both, base)).toBe('mine');
    // The other copy changed by its rider (a note), not only marked missed: the later change stands.
    expect(replaceWins(replaced, { ...base, note: 'tired' })).toBeUndefined();
    // The other copy is not missed: the later change stands.
    expect(replaceWins(replaced, { ...base, status: 'planned' })).toBeUndefined();
    // The other copy has a move this one has not heard of: a change of its own.
    expect(replaceWins(replaced, { ...base, date: today(), movedFrom: yesterday(), movedAt: '2026-12-09T11:00:00Z' })).toBeUndefined();
    // The other copy is the earlier: nothing special.
    expect(replaceWins(replaced, { ...base, updatedAt: '2026-12-09T09:00:00Z' })).toBeUndefined();
    // A later replacement on the other copy, stamped later: no special rule (the stamps decide).
    expect(replaceWins(replaced, { ...replaced, workoutId: 'w-lift', replacedAt: '2026-12-09T11:00:00Z', updatedAt: '2026-12-09T11:00:00Z' })).toBeUndefined();
  });

  it('a real change made on the other device after the move still wins there and here, as the later change', async () => {
    const { moveWins } = await import('./devicesync');
    const base = session('x', yesterday(), 'w-ride', { status: 'missed', updatedAt: '2026-12-09T12:00:00Z' });
    const moved = session('x', today(), 'w-ride', { movedFrom: yesterday(), movedAt: '2026-12-09T10:00:00Z', userEdited: true, updatedAt: '2026-12-09T10:00:00Z' });
    expect(moveWins(moved, base)).toBe('mine');
    expect(moveWins(base, moved)).toBe('remote');
    // The other copy was changed by its rider (another workout), not only marked missed: the later change stands.
    expect(moveWins(moved, { ...base, workoutId: 'w-lift' })).toBeUndefined();
    // Both copies have heard of the same move: nothing special.
    expect(moveWins(moved, { ...moved, date: addDays(today(), 1), updatedAt: '2026-12-09T13:00:00Z' })).toBeUndefined();
    // The other copy is not missed (still to do, on a day to come): the later change stands.
    expect(moveWins(moved, { ...base, status: 'planned' })).toBeUndefined();
  });

  it('marking a session missed is not a change to it: its stamp stays as it was', async () => {
    const { markMissedAll } = await import('../sync/syncService');
    await at('Mac');
    await untracked(() => db.planned.put(session('old', yesterday(), 'w-ride', { status: 'sent', updatedAt: '2026-12-01T08:00:00.000Z' })));
    await db.planned.put(session('new', today(), 'w-ride'));
    expect(await markMissedAll()).toBe(1);
    expect(await db.planned.get('old')).toMatchObject({ status: 'missed', updatedAt: '2026-12-01T08:00:00.000Z' });
    // Anything else written meanwhile is still stamped.
    await db.planned.update('new', { note: 'x' });
    expect(Date.parse((await db.planned.get('new'))!.updatedAt!)).toBeGreaterThan(Date.parse('2026-12-02'));
  });
});
