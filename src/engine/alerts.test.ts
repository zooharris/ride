import { describe, expect, it } from 'vitest';
import { ALERT, dismissAlert, startAlerts, stepAlerts, type AlertInput } from './alerts';

const T = 1_000_000;
const input = (o: Partial<AlertInput> = {}): AlertInput => ({ now: T, riding: true, rideSecs: 120, sensors: [{ id: 'hr', title: 'Polar H10', connected: true }], gpsAcc: 6, ...o });

describe('the alert strip', () => {
  it('calls a sensor lost only after it has been gone a while', () => {
    let s = stepAlerts(startAlerts(), input({ now: T - 1000 })).state; // connected on this ride first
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
    let s = stepAlerts(startAlerts(), input({ now: T - 1000, sensors: [{ id: 'hr', title: 'H', connected: true }] })).state;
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
});
