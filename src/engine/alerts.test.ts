import { describe, expect, it } from 'vitest';
import { ALERT, dismissAlert, startAlerts, stepAlerts, type AlertInput } from './alerts';

const T = 1_000_000;
const input = (o: Partial<AlertInput> = {}): AlertInput => ({ now: T, riding: true, rideSecs: 120, sensors: [{ id: 'hr', title: 'Polar H10', connected: true }], gpsAcc: 6, ...o });

describe('the alert strip', () => {
  it('calls a sensor lost only after it has been gone a while', () => {
    let s = stepAlerts(startAlerts(), input({ now: T - 40000 })).state; // in use on this ride first: connected 30 seconds
    s = stepAlerts(s, input({ now: T - 1000 })).state;
    s = stepAlerts(s, input({ sensors: [{ id: 'hr', title: 'Polar H10', connected: false }] })).state;
    const early = stepAlerts(s, input({ now: T + 5000, sensors: [{ id: 'hr', title: 'Polar H10', connected: false }] }));
    expect(early.alerts).toHaveLength(0);
    const later = stepAlerts(early.state, input({ now: T + ALERT.sensorLostSec * 1000, sensors: [{ id: 'hr', title: 'Polar H10', connected: false }] }));
    expect(later.alerts[0].word).toBe('POLAR H10 LOST');
    expect(stepAlerts(later.state, input({ now: T + 20000 })).alerts).toHaveLength(0);
  });
  it('warns of a low sensor battery once, then lets it go', () => {
    const low = { sensors: [{ id: 'pm', title: 'Power meter', connected: true, battery: 12 }] };
    const a = stepAlerts(startAlerts(), input(low));
    expect(a.alerts[0].kind).toBe('battery');
    expect(stepAlerts(a.state, input({ ...low, now: T + (ALERT.batteryShowSec + 1) * 1000 })).alerts).toHaveLength(0);
  });
  it('calls GPS weak only after a good fix, and after a while', () => {
    const never = stepAlerts(startAlerts(), input({ gpsAcc: undefined, now: T + 60000 }));
    expect(never.alerts).toHaveLength(0);
    let s = stepAlerts(startAlerts(), input()).state;
    s = stepAlerts(s, input({ gpsAcc: 60, now: T + 1000 })).state;
    expect(stepAlerts(s, input({ gpsAcc: 60, now: T + 1000 + ALERT.gpsWeakSec * 1000 })).alerts[0].kind).toBe('gps');
  });
  it('says nothing in the first seconds of a ride, or outside one', () => {
    expect(stepAlerts(startAlerts(), input({ rideSecs: 5, sensors: [{ id: 'hr', title: 'H', connected: false }], now: T + 60000 })).alerts).toHaveLength(0);
    expect(stepAlerts(startAlerts(), input({ riding: false })).alerts).toHaveLength(0);
  });
  it('shows the rain alert for a minute, and a tap clears it', () => {
    const a = stepAlerts(startAlerts(), input({ rain: { line: 'Rain in 12 min', sub: 'light · where you are now' } }));
    expect(a.alerts[0].word).toBe('RAIN IN 12 MIN');
    expect(stepAlerts(dismissAlert(a.state, 'rain'), input({ now: T + 1000 })).alerts).toHaveLength(0);
  });
  it('puts a lost sensor first when several are waiting', () => {
    let s = stepAlerts(startAlerts(), input({ now: T - 40000, sensors: [{ id: 'hr', title: 'H', connected: true }] })).state;
    s = stepAlerts(s, input({ now: T - 1000, sensors: [{ id: 'hr', title: 'H', connected: true }] })).state;
    const lost = { sensors: [{ id: 'hr', title: 'H', connected: false }, { id: 'pm', title: 'P', connected: true, battery: 5 }] };
    s = stepAlerts(s, input(lost)).state;
    const r = stepAlerts(s, input({ ...lost, now: T + 11000 }));
    expect(r.alerts.map((x) => x.kind)).toEqual(['sensor', 'battery']);
  });
});

describe('a device not brought today', () => {
  it('is never called lost; one that was connected on this ride and dropped is', () => {
    let st = startAlerts();
    const t0 = 1_800_000_000_000;
    const at = (secs: number, home: boolean, strap: boolean) => stepAlerts(st, { now: t0 + secs * 1000, riding: true, rideSecs: secs, sensors: [{ id: 'old', title: 'Old strap', connected: home }, { id: 'hr', title: 'Strap', connected: strap }] });
    for (let t = 0; t <= 60; t++) { const r = at(t, false, t < 40); st = r.state; if (t === 60) expect(r.alerts.map((a) => a.key)).toEqual(['lost:hr']); }
  });

  it('never calls lost a device that was only near as the ride began (the Trek lights of 13 Dec)', () => {
    // Three lights left at home: in reach as the ride starts, connected for a few seconds, then out of reach as the
    // rider rides away. They were never in use on the ride, so nothing is said about them, then or later.
    const t0 = 1_000_000;
    let st = startAlerts();
    const lights = (on: boolean) => ['a', 'b', 'c'].map((id) => ({ id, title: `Trek light ${id}`, connected: on }));
    for (let t = 0; t <= 600; t++) {
      const r = stepAlerts(st, { now: t0 + t * 1000, riding: true, rideSecs: t, sensors: lights(t < 12) });
      st = r.state;
      expect(r.alerts).toEqual([]);
    }
  });

  it('calls a device lost once it was in use (30 seconds connected) and then dropped; it may be told again after coming back', () => {
    const t0 = 2_000_000;
    let st = startAlerts();
    const keys: string[][] = [];
    const strap = (t: number) => (t < 100) || (t >= 150 && t < 300);
    for (let t = 0; t <= 400; t++) {
      const r = stepAlerts(st, { now: t0 + t * 1000, riding: true, rideSecs: t, sensors: [{ id: 'hr', title: 'Strap', connected: strap(t) }] });
      st = r.state;
      if (t === 105 || t === 120) keys.push(r.alerts.map((a) => a.key));
      if (t === 120) st = dismissAlert(st, 'lost:hr');
      if (t === 130 || t === 320) keys.push(r.alerts.map((a) => a.key));
    }
    expect(keys).toEqual([[], ['lost:hr'], [], ['lost:hr']]);
  });
});
