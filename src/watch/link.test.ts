import { describe, expect, it, vi } from 'vitest';
import { WATCH_MODEL, WatchLink, type RideControls, type WatchEvent, type WatchPort, type WatchStatus } from './link';
import type { Live } from '../engine/recorder';
import type { WatchState } from './frame';

const live = (state: WatchState): Live => ({ state, moving: true, dist: 0, lapDist: 0, movSecs: 0, elapsed: 0, lapSecs: 0, lapN: 0, asc: 0, desc: 0 });

function setup(status: Partial<WatchStatus>, state: WatchState = 'recording') {
  const events: WatchEvent[] = [];
  const port = {
    watchTake: vi.fn(async () => ({ supported: true, paired: false, installed: false, reachable: false, ...status, events: events.splice(0) })),
    watchSend: vi.fn(async () => undefined),
    watchOpen: vi.fn(async () => ({ opened: true })),
    watchData: vi.fn(async () => undefined),
  } satisfies WatchPort;
  const ride = { st: state, start: vi.fn(), pause: vi.fn(), resume: vi.fn(), lap: vi.fn(), end: vi.fn(), page: vi.fn(), lights: vi.fn(), setField: vi.fn(), heartRate: vi.fn() };
  const controls: RideControls = { ...ride, state: () => ride.st };
  const link = new WatchLink(port, controls);
  const tick = (now: number) => link.tick(now, () => ({ live: live(ride.st), practice: false, imperial: true, offRoute: false, vehicles: [] }));
  return { port, ride, link, tick, events };
}

describe('the phone-to-watch link', () => {
  it('with no watch app, sends nothing and only asks now and then (Cockpit as today)', async () => {
    const { port, tick } = setup({ paired: true, installed: false });
    for (let t = 0; t < 30000; t += 1000) await tick(t);
    expect(port.watchSend).not.toHaveBeenCalled();
    expect(port.watchTake).toHaveBeenCalledTimes(2);
  });

  it('counts as a sensor only while its app is connected and can send heart rate (14 Dec, 11:40 pm)', async () => {
    expect(setup({ paired: true, installed: false, reachable: true }).link.sensing(0)).toBe(false);
    const away = setup({ paired: true, installed: true, reachable: false });
    await away.tick(0);
    expect(away.link.sensing(1000)).toBe(false);
    // A heart rate heard makes it a sensor for a few seconds, even out of quick reach.
    away.link.take({ t: 1000, k: 'hr', bpm: 121.4 });
    expect(away.link.sensing(2000)).toBe(true);
    expect(away.link.bpm).toBe(121);
    expect(away.link.sensing(1000 + 16000)).toBe(false);
    const near = setup({ paired: true, installed: true, reachable: true });
    await near.tick(0);
    expect(near.link.sensing(0)).toBe(true);
    // No watch at all (a browser): never.
    expect(new WatchLink(undefined, near.ride as unknown as RideControls).sensing(0)).toBe(false);
  });

  it('goes by the watch\'s own name and lists only what it sends or has said it can send (15 Dec)', async () => {
    const w = setup({ paired: true, installed: true, reachable: true });
    await w.tick(0);
    // Before it says who it is: the model name watchOS reports, and nothing assumed of it.
    expect(w.link.title).toBe(WATCH_MODEL);
    expect(w.link.gives(0)).toEqual([]);
    // It says who it is: its own name, and nothing it can send yet.
    w.link.introduced(JSON.stringify({ n: 'Blue Watch', m: 'Apple Watch', g: [] }));
    expect(w.link.title).toBe('Blue Watch');
    expect(w.link.gives(0)).toEqual([]);
    // Only its model: the model.
    w.link.introduced(JSON.stringify({ m: 'Model X' }));
    expect(w.link.title).toBe('Model X');
    // A heart rate sent: heart rate is listed, with its reading while current.
    w.link.take({ t: 1000, k: 'hr', bpm: 118 });
    expect(w.link.gives(1500)).toEqual(['hr']);
    expect(w.link.bpmNow(1500)).toBe(118);
    expect(w.link.bpmNow(1000 + 16000)).toBeUndefined();
    // Something it says it can send, other than heart rate, is listed as said; an unknown word is not.
    w.link.introduced(JSON.stringify({ n: 'Blue Watch', g: ['cadence', 'teleport'] }));
    expect(w.link.gives(1500)).toEqual(['hr', 'cadence']);
    // Not connected: nothing listed; and what it sent is forgotten once it has gone.
    w.port.watchTake.mockImplementation(async () => ({ supported: true, paired: true, installed: true, reachable: false, events: [] }));
    await w.tick(60000);
    expect(w.link.gives(60000)).toEqual([]);
    w.link.introduced('not json');
    expect(w.link.title).toBe('Blue Watch');
  });

  it('takes its name from what the phone\'s side passes on', async () => {
    const w = setup({ paired: true, installed: true, reachable: true });
    w.port.watchTake.mockImplementation(async () => ({ supported: true, paired: true, installed: true, reachable: true, events: [], me: JSON.stringify({ n: 'Garden Watch', m: 'Apple Watch', g: ['hr'] }) }));
    await w.tick(0);
    expect(w.link.title).toBe('Garden Watch');
    expect(w.link.gives(0)).toEqual(['hr']);
  });

  it('in a browser (no phone side) does nothing at all', async () => {
    const link = new WatchLink(undefined, { state: () => 'idle', start: vi.fn(), pause: vi.fn(), resume: vi.fn(), lap: vi.fn(), end: vi.fn(), page: vi.fn(), lights: vi.fn(), setField: vi.fn(), heartRate: vi.fn() });
    await link.tick(0, () => { throw new Error('not asked'); });
    expect(link.sent).toBe(0);
  });

  it('sends a frame each second while a ride is on, and every five seconds before one', async () => {
    const a = setup({ paired: true, installed: true, reachable: true });
    for (let t = 0; t < 10000; t += 1000) await a.tick(t);
    expect(a.port.watchSend).toHaveBeenCalledTimes(10);
    const b = setup({ paired: true, installed: true, reachable: true }, 'idle');
    for (let t = 0; t < 10000; t += 1000) await b.tick(t);
    expect(b.port.watchSend).toHaveBeenCalledTimes(2);
    expect(JSON.parse((b.port.watchSend.mock.calls[0] as unknown as [{ frame: string }])[0].frame)).toMatchObject({ st: 'idle', v: 1 });
  });

  it('acts on each watch button once, and only where it makes sense', async () => {
    const { ride, link } = setup({ paired: true, installed: true });
    link.take({ t: 1, k: 'cmd', c: 'pause', id: 'a' });
    link.take({ t: 1, k: 'cmd', c: 'pause', id: 'a' });
    expect(ride.pause).toHaveBeenCalledTimes(1);
    link.take({ t: 2, k: 'cmd', c: 'resume', id: 'b' });
    expect(ride.resume).not.toHaveBeenCalled();
    link.take({ t: 3, k: 'cmd', c: 'start', id: 'c' });
    expect(ride.start).not.toHaveBeenCalled();
    link.take({ t: 4, k: 'cmd', c: 'lap', id: 'd' });
    expect(ride.lap).toHaveBeenCalledTimes(1);
    ride.st = 'paused';
    link.take({ t: 5, k: 'cmd', c: 'resume', id: 'e' });
    expect(ride.resume).toHaveBeenCalledTimes(1);
  });

  it('ends a ride once when End arrives twice (queue and list), so the ride is saved once and written to Health at most once', () => {
    const { ride, link } = setup({ paired: true, installed: true }, 'paused');
    link.take({ t: 1, k: 'cmd', c: 'end', id: 'z' });
    link.take({ t: 1, k: 'cmd', c: 'end', id: 'z' });
    expect(ride.end).toHaveBeenCalledTimes(1);
    expect(ride.end).toHaveBeenCalledWith(1);
  });

  it('ends a ride only while it is paused, as the watch offers End only then', () => {
    const { ride, link } = setup({ paired: true, installed: true }, 'recording');
    link.take({ t: 1, k: 'cmd', c: 'end', id: 'y' });
    expect(ride.end).not.toHaveBeenCalled();
  });

  it('acts at the moment the button was pressed, so a press kept while the screens slept lands where it was made', () => {
    const { ride, link } = setup({ paired: true, installed: true }, 'recording');
    link.take({ t: 123456, k: 'cmd', c: 'pause', id: 'p' });
    expect(ride.pause).toHaveBeenCalledWith(123456);
  });

  it(`turns the phone's pages and its lights from the Remote (board 6)`, () => {
    const { ride, link } = setup({ paired: true, installed: true }, 'recording');
    link.take({ t: 1, k: 'cmd', c: 'next', id: 'n' });
    link.take({ t: 2, k: 'cmd', c: 'prev', id: 'v' });
    link.take({ t: 3, k: 'cmd', c: 'lights', id: 'l' });
    expect(ride.page.mock.calls).toEqual([[1], [-1]]);
    expect(ride.lights).toHaveBeenCalledTimes(1);
  });

  it('starts a ride from the watch only when none is on', () => {
    const { ride, link } = setup({ paired: true, installed: true }, 'idle');
    link.take({ t: 1, k: 'cmd', c: 'start', id: 's' });
    expect(ride.start).toHaveBeenCalledTimes(1);
  });

  it(`passes the watch's heart rate on as a source, and ignores readings no heart makes`, async () => {
    const s = setup({ paired: true, installed: true });
    s.events.push({ t: 10, k: 'hr', bpm: 141.6 }, { t: 11, k: 'hr', bpm: 0 }, { t: 12, k: 'hr', bpm: 400 });
    await s.tick(0);
    expect(s.ride.heartRate).toHaveBeenCalledTimes(1);
    expect(s.ride.heartRate).toHaveBeenCalledWith(10, 142);
  });

  it('opens the watch app for a ride started on the phone, only when there is a watch app', async () => {
    const yes = setup({ paired: true, installed: true });
    await yes.tick(0);
    yes.link.rideStarted();
    expect(yes.port.watchOpen).toHaveBeenCalledTimes(1);
    const no = setup({ paired: true, installed: false });
    await no.tick(0);
    no.link.rideStarted();
    expect(no.port.watchOpen).not.toHaveBeenCalled();
  });

  it(`sets a field chosen on the watch on the phone's own list, once (board 11; item 3)`, () => {
    const { ride, link } = setup({ paired: true, installed: true });
    link.take({ t: 1, k: 'cmd', c: 'field:w-key:0:np', id: 'f1' });
    link.take({ t: 1, k: 'cmd', c: 'field:w-key:0:np', id: 'f1' });
    expect(ride.setField).toHaveBeenCalledTimes(1);
    expect(ride.setField).toHaveBeenCalledWith('w-key', 0, 'np');
  });

  it(`sends the route's outline once, again only when it changes or the watch asks for it (board 9)`, async () => {
    const { port, link, tick } = setup({ paired: true, installed: true });
    await tick(0);
    link.sendRoute('r1', () => 'A');
    link.sendRoute('r1', () => 'A');
    expect(port.watchData).toHaveBeenCalledTimes(1);
    link.take({ t: 1, k: 'cmd', c: 'route?', id: 'q' });
    link.sendRoute('r1', () => 'A');
    link.sendRoute('r2', () => 'B');
    expect(port.watchData.mock.calls.map((c) => (c as unknown as [{ k: string; data: string }])[0].data)).toEqual(['A', 'A', 'B']);
  });

  it('sends nothing for the map without a watch app', () => {
    const { port, link } = setup({ paired: true, installed: false });
    link.sendRoute('r1', () => 'A');
    link.sendRoads(async () => 'R');
    expect(port.watchData).not.toHaveBeenCalled();
  });
});
