import { beforeAll, describe, expect, it } from 'vitest';
import { defaults, loadSettings, readSaver, type Settings, type Theme } from '../settings';
import { readSetup, setupBody, withSetup } from '../setupBackup';
import { ALERT, dismissAlert, startAlerts, stepAlerts, type AlertInput } from './alerts';
import { rideScreen, saverOn, wakeScreen } from './saver';
import { THRESHOLDS } from './thresholds';

const store = new Map<string, string>();
const g = globalThis as unknown as Record<string, unknown>;
// The hub reads its settings from storage and listens to the page as it loads; the tests give it a quiet stand-in.
g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear() };
g.window ??= globalThis;
g.document ??= { addEventListener() {}, hidden: false };
let hub: typeof import('../hub').hub;
beforeAll(async () => { hub = (await import('../hub')).hub; });

const LOOKS: Theme[] = ['night', 'day', 'black', 'red'];
const T = 2_000_000;
const low = 0.2;
const ride = (o: Partial<AlertInput> = {}): AlertInput => ({ now: T, riding: true, rideSecs: 300, sensors: [], gpsAcc: 5, phone: { battery: low, charging: false, saverOn: false }, ...o });
const offers = (r: { alerts: Array<{ key: string }> }) => r.alerts.filter((a) => a.key === 'saver');

describe('the battery saver is the rider\'s (brief of 9 Dec)', () => {
  it('is off by default', () => {
    expect(defaults().saver).toBe('off');
    store.clear();
    expect(loadSettings().saver).toBe('off');
    expect(saverOn(defaults())).toBe(false);
  });

  it("reads a stored 'auto' as off, from the phone and from a setup backup", () => {
    store.clear();
    store.set('antogoRideSettings', JSON.stringify({ ...defaults(), saver: 'auto' }));
    expect(loadSettings().saver).toBe('off');
    store.set('antogoRideSettings', JSON.stringify({ ...defaults(), saver: 'on' }));
    expect(loadSettings().saver).toBe('on');
    expect(readSaver('auto')).toBe('off');
    expect(readSaver(undefined)).toBe('off');
    const f = readSetup(setupBody('a', 'Phone', { ...defaults(), saver: 'auto' } as unknown as Settings))!;
    expect(withSetup(f).saver).toBe('off');
    expect(withSetup(readSetup(setupBody('a', 'Phone', { ...defaults(), saver: 'on' }))!).saver).toBe('on');
  });

  it('a low battery alone never turns it on, changes the look, dims or slows the map', () => {
    hub.update({ saver: 'off' });
    hub.battery = 0.05; hub.charging = false;
    expect(hub.saving).toBe(false);
    for (const theme of LOOKS) for (const map3d of [false, true]) {
      hub.update({ theme, map3d, autoLook: false });
      const r = rideScreen(hub.settings);
      expect(r.settings.theme).toBe(theme);
      expect(r.settings.map3d).toBe(map3d);
      expect(r.dimAfterS).toBe(0);
      expect(r.slowMap).toBe(false);
    }
    // Stepping the strip with a low battery only offers the saver; the setting is untouched.
    const r = stepAlerts(startAlerts(), ride());
    expect(offers(r)).toHaveLength(1);
    expect(hub.settings.saver).toBe('off');
    hub.battery = undefined;
  });

  it('is offered once per ride, only under the threshold and unplugged, and goes when ignored', () => {
    expect(offers(stepAlerts(startAlerts(), ride({ phone: { battery: THRESHOLDS.saverBelow + 0.01, charging: false, saverOn: false } })))).toHaveLength(0);
    expect(offers(stepAlerts(startAlerts(), ride({ phone: { battery: low, charging: true, saverOn: false } })))).toHaveLength(0);
    expect(offers(stepAlerts(startAlerts(), ride({ phone: { battery: low, charging: false, saverOn: true } })))).toHaveLength(0);
    expect(offers(stepAlerts(startAlerts(), ride({ riding: false })))).toHaveLength(0);
    const first = stepAlerts(startAlerts(), ride());
    const a = offers(first)[0] as unknown as { word: string; action: { job: string; label: string } };
    expect([a.word, (a as unknown as { detail: string }).detail]).toEqual(['20%', 'Phone battery']);
    expect(a.action).toEqual({ job: 'saverOn', label: 'Turn on battery saver' });
    // Still there a little later; gone once its time is up; and never back on the same ride, however low it goes.
    const later = stepAlerts(first.state, ride({ now: T + 10_000 }));
    expect(offers(later)).toHaveLength(1);
    const gone = stepAlerts(later.state, ride({ now: T + THRESHOLDS.saverOfferS * 1000 + 1 }));
    expect(offers(gone)).toHaveLength(0);
    expect(offers(stepAlerts(gone.state, ride({ now: T + 600_000, phone: { battery: 0.05, charging: false, saverOn: false } })))).toHaveLength(0);
    // Dismissed: gone for the ride.
    const dismissed = dismissAlert(first.state, 'saver');
    expect(offers(stepAlerts(dismissed, ride({ now: T + 1000 })))).toHaveLength(0);
    // Plugged in while it shows: it goes and does not come back on unplugging.
    const plugged = stepAlerts(first.state, ride({ now: T + 1000, phone: { battery: low, charging: true, saverOn: false } }));
    expect(offers(plugged)).toHaveLength(0);
    expect(offers(stepAlerts(plugged.state, ride({ now: T + 2000 })))).toHaveLength(0);
    // A rider who has the saver on under the threshold and then turns it off is not answered with the offer.
    const had = stepAlerts(startAlerts(), ride({ phone: { battery: low, charging: false, saverOn: true } }));
    expect(offers(stepAlerts(had.state, ride({ now: T + 1000 })))).toHaveLength(0);
    // With the saver on above the threshold and turned off there, the offer is still made when the battery drops under it.
    const above = stepAlerts(startAlerts(), ride({ phone: { battery: 0.8, charging: false, saverOn: true } }));
    expect(offers(stepAlerts(above.state, ride({ now: T + 1000 })))).toHaveLength(1);
    // A new ride may offer it again.
    const ended = stepAlerts(gone.state, ride({ riding: false }));
    expect(offers(stepAlerts(ended.state, ride({ now: T + 700_000 })))).toHaveLength(1);
  });

  it('is never offered while the strip is hidden (a car behind, Paused, Lap...), and is offered once it can be seen', () => {
    const car = stepAlerts(startAlerts(), ride({ stripHidden: true }));
    expect(offers(car)).toHaveLength(0);
    const clear = stepAlerts(car.state, ride({ now: T + 8000 }));
    expect(offers(clear)).toHaveLength(1);
    // A car arriving while it shows hides it, and the time behind the car is not counted against it.
    let st = stepAlerts(clear.state, ride({ now: T + 9000, stripHidden: true }));
    expect(offers(st)).toHaveLength(0);
    st = stepAlerts(st.state, ride({ now: T + 30_000, stripHidden: true }));
    expect(offers(st)).toHaveLength(0);
    // Seen again, second by second, it gets its whole time, and goes once that is up.
    const back = T + 300_000;
    for (let k = 0; k < THRESHOLDS.saverOfferS; k++) { st = stepAlerts(st.state, ride({ now: back + k * 1000 })); expect(offers(st)).toHaveLength(1); }
    expect(offers(stepAlerts(st.state, ride({ now: back + THRESHOLDS.saverOfferS * 1000 })))).toHaveLength(0);
  });

  it('turns on from the offer, and keeps the rider\'s look with it on', () => {
    hub.update({ saver: 'off', theme: 'day', autoLook: false, map3d: true });
    hub.alerts = stepAlerts(startAlerts(), ride()).alerts;
    expect(hub.alerts.some((a) => a.key === 'saver')).toBe(true);
    hub.setSaver(true);
    expect(hub.saving).toBe(true);
    expect(hub.settings.saver).toBe('on');
    expect(hub.alerts.some((a) => a.key === 'saver')).toBe(false);
    // With it on, nothing is offered.
    expect(offers(stepAlerts(startAlerts(), ride({ phone: { battery: low, charging: false, saverOn: hub.saving } })))).toHaveLength(0);
    for (const theme of LOOKS) for (const map3d of [false, true]) {
      hub.update({ theme, map3d });
      const r = rideScreen(hub.settings);
      expect(r.settings).toBe(hub.settings);
      expect(r.settings.theme).toBe(theme);
      expect(r.settings.map3d).toBe(map3d);
      expect(r.dimAfterS).toBe(THRESHOLDS.saverDimAfterS);
      expect(r.slowMap).toBe(true);
    }
    hub.setSaver(false);
    expect(hub.saving).toBe(false);
    expect(rideScreen(hub.settings).dimAfterS).toBe(0);
  });
  it('counts its time only while it is the first row seen, and waits queued behind another alert', () => {
    const rain = { line: 'Rain in 10 min', sub: 'Light' };
    // Queued behind rain ("1 more"): kept in the list, its time untouched.
    let st = stepAlerts(startAlerts(), ride({ rain }));
    expect(st.alerts.map((a) => a.key)).toEqual(['rain', 'saver']);
    st = stepAlerts(st.state, ride({ now: T + 50_000 }));
    expect(st.alerts.map((a) => a.key)).toEqual(['rain', 'saver']);
    st = stepAlerts(dismissAlert(st.state, 'rain'), ride({ now: T + 50_000 }));
    expect(st.alerts.map((a) => a.key)).toEqual(['saver']);
    // Now seen: the full time from here.
    st = stepAlerts(st.state, ride({ now: T + 50_000 + THRESHOLDS.saverOfferS * 1000 - 1000 }));
    expect(offers(st)).toHaveLength(1);
    expect(offers(stepAlerts(st.state, ride({ now: T + 50_000 + THRESHOLDS.saverOfferS * 1000 + 1000 })))).toHaveLength(0);
  });

  it('is only paused by an unknown reading or a bounce back to the threshold', () => {
    let st = stepAlerts(startAlerts(), ride());
    st = stepAlerts(st.state, ride({ now: T + 10_000 }));
    expect(st.state.saver!.leftMs).toBe(THRESHOLDS.saverOfferS * 1000 - 10_000);
    let now = T + 10_000;
    for (const phone of [{ battery: undefined, charging: false, saverOn: false }, { battery: THRESHOLDS.saverBelow, charging: false, saverOn: false }]) {
      // Not shown, and not counted, however long it lasts; back with the time it had.
      for (let k = 0; k < 3; k++) { now += 30_000; st = stepAlerts(st.state, ride({ now, phone })); expect(offers(st)).toHaveLength(0); }
      now += 1000; st = stepAlerts(st.state, ride({ now }));
      expect(offers(st)).toHaveLength(1);
      expect(st.state.saver!.leftMs).toBe(THRESHOLDS.saverOfferS * 1000 - 10_000);
    }
  });

  it('waits for the ride to settle when the battery is already low at the start', () => {
    let st = stepAlerts(startAlerts(), ride({ rideSecs: 0 }));
    expect(offers(st)).toHaveLength(0);
    st = stepAlerts(st.state, ride({ now: T + (ALERT.settleSec - 1) * 1000, rideSecs: ALERT.settleSec - 1 }));
    expect(offers(st)).toHaveLength(0);
    st = stepAlerts(st.state, ride({ now: T + ALERT.settleSec * 1000, rideSecs: ALERT.settleSec }));
    expect(offers(st)).toHaveLength(1);
    expect(st.state.saver!.leftMs).toBe(THRESHOLDS.saverOfferS * 1000);
  });

  it('brightens the dimmed screen for a car coming up, a new alert or a turn called, and not for anything else', () => {
    const quiet = { carBehind: false, alerts: ['gps'], turnCalled: false };
    expect(wakeScreen(undefined, quiet)).toBe(false);
    expect(wakeScreen(quiet, { ...quiet })).toBe(false);
    expect(wakeScreen(quiet, { ...quiet, alerts: [] })).toBe(false);
    expect(wakeScreen(quiet, { ...quiet, carBehind: true })).toBe(true);
    expect(wakeScreen({ ...quiet, carBehind: true }, { ...quiet, carBehind: true })).toBe(false);
    expect(wakeScreen(quiet, { ...quiet, alerts: ['gps', 'rain'] })).toBe(true);
    expect(wakeScreen(quiet, { ...quiet, turnCalled: true })).toBe(true);
    expect(wakeScreen({ ...quiet, turnCalled: true }, { ...quiet, turnCalled: true })).toBe(false);
  });
});
