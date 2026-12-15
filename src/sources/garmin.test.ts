import { describe, expect, it } from 'vitest';
import { CHANNEL_PAIRS, CONTROL_IO, GARMIN, GarminUnit, RADAR_FULL, RADAR_STREAM, WHO, readModes } from './garmin';
import { MSG, clockChanges, cobsDecode, cobsEncode, decodeMessage, encodeMessage, garminTime, readUnitInfo } from './gfdi';
import { RELIABLE, Reliable, frameHeader, readHeader, type Timers } from './mlr';
import { PretendUnit, type PretendOptions } from './pretendGarmin';
import { CAMERA_SETTINGS } from './camera';

/** A clock the test moves by hand. */
class Clock implements Timers {
  t = 1_797_288_000_000;
  private q: Array<{ at: number; fn: () => void; id: number }> = [];
  private n = 0;
  now = () => this.t;
  after = (ms: number, fn: () => void) => { const id = this.n++; this.q.push({ at: this.t + ms, fn, id }); return () => { this.q = this.q.filter((x) => x.id !== id); }; };
  /** Let time pass, a few milliseconds at a time, with the promises in between run. */
  async run(ms: number): Promise<void> {
    const end = this.t + ms;
    while (this.t < end) {
      for (let i = 0; i < 6; i++) await Promise.resolve();
      this.t += 2;
      const due = this.q.filter((x) => x.at <= this.t).sort((a, b) => a.at - b.at);
      this.q = this.q.filter((x) => x.at > this.t);
      for (const d of due) d.fn();
    }
    for (let i = 0; i < 6; i++) await Promise.resolve();
  }
}

function connect(o: PretendOptions) {
  const clock = new Clock();
  const unit = new PretendUnit(o, clock);
  const events = { light: [] as Array<{ modes: Array<{ mode: number; name: string }>; mode?: number }>, trouble: [] as boolean[], stream: [] as string[], pairAgain: 0, brake: [] as string[], camera: 0, log: [] as string[], named: [] as string[] };
  const s = new GarminUnit(unit.port, clock, unit.chars, {
    light: (l) => events.light.push(l), lightTrouble: (on) => events.trouble.push(on), radarStream: (c) => events.stream.push(c),
    pairAgain: () => { events.pairAgain++; }, brake: (p) => events.brake.push(p), camera: () => { events.camera++; }, log: (l) => events.log.push(l),
    named: (n) => events.named.push(n),
  });
  unit.deliver = (c, b) => s.take(c, b);
  unit.fault = (c, op, code) => s.fault(c, op, code, 'CBATTErrorDomain');
  return { clock, unit, s, events };
}
const lastMode = (e: ReturnType<typeof connect>['events']) => e.light[e.light.length - 1];

describe('Garmin device messages, coded as on the air', () => {
  it('COBS-codes and decodes any bytes, zeros and long runs included', () => {
    for (const data of [[], [0], [1, 2, 0, 3], Array.from({ length: 600 }, (_, i) => i % 7 === 0 ? 0 : i & 0xff), Array(300).fill(5)]) {
      const coded = cobsEncode(Uint8Array.from(data));
      expect(coded[0]).toBe(0); expect(coded[coded.length - 1]).toBe(0);
      expect([...coded.subarray(1, -1)].includes(0)).toBe(false);
      expect([...cobsDecode(coded.subarray(1))]).toEqual(data);
    }
  });
  it('builds a message the way the units check it (a reply as Garmin\'s app sent it)', () => {
    const m = encodeMessage({ type: MSG.RESPONSE, num: 1, body: Uint8Array.from([0xba, 0x13, 0]) });
    expect(Array.from(m, (x) => x.toString(16).padStart(2, '0')).join('')).toBe('09000081ba13009de9');
    expect(decodeMessage(m)).toMatchObject({ type: MSG.RESPONSE, num: 1 });
    expect(decodeMessage(Uint8Array.from([...m.subarray(0, -1), 0]))).toBeUndefined();
  });
  it('reads what a unit says about itself', () => {
    const u = new PretendUnit({ kind: 'radar' }, new Clock());
    const info = readUnitInfo((u as unknown as { deviceInfo(): Uint8Array }).deviceInfo());
    expect(info).toMatchObject({ protocol: 151, product: 9999, names: ['PretendRadar', 'PretendRadar', ''] });
  });
  it('finds the next two changes of the clock, and none where there are none', () => {
    // A place five hours behind UTC that moves forward an hour in March and back in November (as in the capture).
    const offset = (ms: number) => { const d = new Date(ms); const y = d.getUTCFullYear(); const mar = Date.UTC(y, 2, 14, 7), nov = Date.UTC(y, 10, 7, 6); return ms >= mar && ms < nov ? -240 : -300; };
    const [a, b] = clockChanges(Date.UTC(2026, 11, 14, 23), offset);
    expect(a).toBe(garminTime(Date.UTC(2027, 2, 14, 7)));
    expect(b).toBe(garminTime(Date.UTC(2027, 10, 7, 6)));
    expect(clockChanges(Date.UTC(2026, 11, 14), () => 60)).toEqual([0, 0]);
  });
});

describe('the reliable channel', () => {
  const pair = () => {
    const clock = new Clock();
    const got: { a: number[][]; b: number[][] } = { a: [], b: [] };
    const wire: { a: Uint8Array[]; b: Uint8Array[] } = { a: [], b: [] };
    const a: Reliable = new Reliable(3, (f) => wire.b.push(f), (p) => got.a.push([...p]), clock);
    const b: Reliable = new Reliable(3, (f) => wire.a.push(f), (p) => got.b.push([...p]), clock);
    const flush = (drop?: (f: Uint8Array, to: 'a' | 'b') => boolean) => { for (let i = 0; i < 40 && (wire.a.length || wire.b.length); i++) { const fa = wire.a.splice(0), fb = wire.b.splice(0); for (const f of fa) if (!drop?.(f, 'a')) a.frame(f); for (const f of fb) if (!drop?.(f, 'b')) b.frame(f); } };
    return { clock, a, b, got, wire, flush };
  };
  it('numbers its frames and acknowledges each by number, as Garmin\'s units do', () => {
    expect(frameHeader(7, 1, 0)).toEqual([0xf0, 0x40]);
    expect(readHeader(Uint8Array.from([0xb1, 0x45]))).toEqual({ handle: 3, req: 5, seq: 5 });
    expect(readHeader(Uint8Array.from([0xa0, 0x40]))).toEqual({ handle: 2, req: 1, seq: 0 });
  });
  it('delivers in order, takes a repeated frame without falling out of step, and sends again what is lost', async () => {
    const p = pair();
    for (let i = 0; i < 70; i++) p.a.post(Uint8Array.from([i]));
    let n = 0;
    // Every fifth frame from a to b is lost, and every frame of b's is delivered twice.
    p.flush((f) => f.length > 2 && ++n % 5 === 0);
    for (let k = 0; k < 20 && p.a.waiting; k++) { await p.clock.run(RELIABLE.resendMs + 10); p.flush(); }
    expect(p.got.b.map((x) => x[0])).toEqual(Array.from({ length: 70 }, (_, i) => i));
    expect(p.a.resends).toBeGreaterThan(0);
    // The same frame twice: taken once.
    const q = pair();
    q.a.post(Uint8Array.from([9]));
    const f = q.wire.b[0];
    q.b.frame(f); q.b.frame(f);
    expect(q.got.b).toEqual([[9]]);
    expect(q.b.repeats).toBe(1);
  });
});

describe('a pretend radar with a tail light (as a RearVue 820 behaves)', () => {
  it('first pairing: the refused listen is asked again once iOS has paired, then the whole exchange runs', async () => {
    const c = connect({ kind: 'radar', unpaired: true });
    void c.s.start();
    await c.clock.run(15000);
    expect(c.unit.seen.filter((x) => x === 'listen 2810').length).toBe(2);
    expect(c.s.exchange).toBe('done');
    expect(c.events.pairAgain).toBe(0);
  });
  it('passes on the names the unit gives itself, for a name cut short to be made whole (14 Dec, late night)', async () => {
    const c = connect({ kind: 'radar' });
    void c.s.start();
    await c.clock.run(12000);
    expect(c.events.named).toContain('PretendRadar');
  });
  it('reconnection: the same order without pairing; names the app as Cockpit; never asks for service 0x16 or the description', async () => {
    const c = connect({ kind: 'radar' });
    void c.s.start();
    await c.clock.run(12000);
    expect(c.s.exchange).toBe('done');
    const types = c.unit.messages.map((m) => m.type);
    expect(types.slice(0, 4)).toEqual([MSG.RESPONSE, MSG.RESPONSE, MSG.CONFIGURATION, MSG.PROTOBUF_REQUEST]);
    const info = c.unit.messages[0];
    expect(new TextDecoder().decode(info.body)).toContain(WHO.name);
    // The time, answered with the unit's own reference back.
    const time = c.unit.messages.find((m) => m.type === MSG.RESPONSE && (m.body[0] | (m.body[1] << 8)) === MSG.TIME)!;
    expect([...time.body.subarray(3, 7)]).toEqual([0x12, 0x34, 0x56, 0x78]);
    // The third protobuf request names the unit by the id it gave.
    const third = c.unit.messages.filter((m) => m.type === MSG.PROTOBUF_REQUEST).pop()!;
    expect([...third.body].join()).toContain([0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88].join());
    const writes = c.unit.seen.filter((x) => x.startsWith('write 282')).map((x) => x.split(' ')[2]);
    expect(writes.some((h) => h.startsWith('0000') && h.slice(20, 24) === '1600')).toBe(false);
    expect(writes.some((h) => h.startsWith('0000') && h.slice(20, 24) === '1820')).toBe(false);
    // The fuller stream, as Garmin's app asks for it, and not the plain one.
    expect(c.events.stream).toEqual([RADAR_FULL]);
    expect(c.unit.seen).not.toContain('listen 3203');
  });
  it('takes the unit\'s repeated first frame without falling out of step', async () => {
    const c = connect({ kind: 'radar', repeatFirst: true });
    // The phone is slow to answer the first time (as in the capture), so the unit repeats itself.
    const slow = c.unit.deliver;
    let first = true;
    c.unit.deliver = (ch, b) => { if (first && b[0] === 0xf0) { first = false; c.clock.after(1100, () => slow(ch, b)); return; } slow(ch, b); };
    void c.s.start();
    await c.clock.run(15000);
    expect(c.s.exchange).toBe('done');
    expect(c.unit.messages.filter((m) => m.type === MSG.RESPONSE && (m.body[0] | (m.body[1] << 8)) === MSG.DEVICE_INFO).length).toBe(1);
  });
  it('uses a different channel pair when the first is held by something else', async () => {
    const c = connect({ kind: 'radar', busy: [0] });
    void c.s.start();
    await c.clock.run(15000);
    expect(c.s.pair).toEqual(CHANNEL_PAIRS[1]);
    expect(c.s.exchange).toBe('done');
  });
  it('lists the tail light\'s own modes, sets every one, and follows the unit\'s own button', async () => {
    const c = connect({ kind: 'radar' });
    void c.s.start();
    await c.clock.run(12000);
    expect(lastMode(c.events).modes.map((m) => `${m.mode} ${m.name}`)).toEqual(['1 Max solid', '2 Peloton', '3 Night flash', '4 Day flash', '5 Off']);
    expect(lastMode(c.events).mode).toBe(5);
    for (const m of [1, 2, 3, 4, 5]) {
      const done = c.s.setLight(m);
      await c.clock.run(300);
      expect(await done).toBe(true);
      expect(c.unit.seen).toContain(`write 2f11 0700${m.toString(16).padStart(2, '0')}`);
      expect(lastMode(c.events).mode).toBe(m);
    }
    c.unit.pressButton();
    await c.clock.run(100);
    expect(lastMode(c.events).mode).toBe(1);
  });
  it('reads and sets the brake light: Solid, Flashing, Off', async () => {
    const c = connect({ kind: 'radar' });
    void c.s.start();
    await c.clock.run(12000);
    expect(c.s.brakePattern).toBe('solid');
    for (const [p, hex] of [['flashing', '041008'], ['off', '041000'], ['solid', '041004']] as const) {
      const done = c.s.setBrake(p);
      await c.clock.run(200);
      expect(await done).toBe(true);
      expect(c.unit.seen).toContain(`write 2f11 ${hex}`);
      expect(c.s.brakePattern).toBe(p);
    }
  });
  it('asks for the plain stream, silently, when the fuller one does not start', async () => {
    const c = connect({ kind: 'radar', fullDead: true });
    void c.s.start();
    await c.clock.run(12000 + GARMIN.fullStreamMs);
    expect(c.unit.seen).toContain('listen 3203');
    expect(c.events.stream).toEqual([RADAR_STREAM]);
  });
  it('a light whose control point does not answer alone shows it, and is tried again quietly; the radar carries on', async () => {
    const c = connect({ kind: 'radar', controlDead: true });
    void c.s.start();
    await c.clock.run(20000);
    expect(c.s.exchange).toBe('done');
    expect(c.events.stream).toEqual([RADAR_FULL]);
    // No list of modes came, so nothing is shown as a light yet; a mode asked for is tried again.
    void c.s.setLight(2);
    await c.clock.run(3000);
    expect(c.events.trouble).toEqual([true]);
    const tries = () => c.unit.seen.filter((x) => x === 'write 2f11 070002').length;
    const before = tries();
    await c.clock.run(GARMIN.lightRetryMs + 3000);
    expect(tries()).toBeGreaterThan(before);
    // It answers again: the trouble clears.
    c.unit.o.controlDead = false;
    await c.clock.run(GARMIN.lightRetryMs + 3000);
    expect(c.events.trouble).toEqual([true, false]);
  });
  it('says once that the unit must be paired again when it keeps refusing', async () => {
    const c = connect({ kind: 'radar', bondGone: true });
    void c.s.start();
    await c.clock.run(40000);
    expect(c.events.pairAgain).toBeGreaterThanOrEqual(1);
  });
});

describe('a pretend camera light (as a Varia Vue behaves)', () => {
  it('opens its channel as Garmin\'s app does, lists the front light\'s modes, and sets each', async () => {
    const c = connect({ kind: 'camera' });
    void c.s.start();
    await c.clock.run(12000);
    const writes = c.unit.seen.filter((x) => x.startsWith('write 2820')).map((x) => x.split(' ')[2]);
    expect(writes.slice(0, 3)).toEqual(['0005564d4100000000010000', '0000564d410000000001040000', '0000564d410000000001180002']);
    expect(writes[3]).toBe('a000000000000000');
    expect(lastMode(c.events).modes.map((m) => m.name)).toEqual(['High', 'Medium', 'Low', 'Night flash', 'Day flash', 'Off']);
    for (const m of [2, 3, 4, 5, 6]) { void c.s.setLight(m); await c.clock.run(300); expect(lastMode(c.events).mode).toBe(m); }
  });
  it('keeps a clip and stops it, takes a photo, and says "Recording" from what the unit reports', async () => {
    const c = connect({ kind: 'camera' });
    void c.s.start();
    await c.clock.run(15000);
    const cam = c.s.camera!;
    expect(cam.offers('clip') && cam.offers('photo')).toBe(true);
    expect(c.unit.seen.some((x) => x.startsWith('write 3104 '))).toBe(true);
    expect(cam.recording).toBe(false);
    void cam.clip(true); await c.clock.run(50);
    expect(c.unit.seen).toContain('write 3103 01');
    expect(cam.state.clip).toBe(true);
    expect(cam.recording).toBe(true);
    void cam.clip(false); await c.clock.run(50);
    expect(c.unit.seen).toContain('write 3103 80');
    expect(cam.state.clip).toBe(false);
    void cam.photo(); await c.clock.run(50);
    expect(cam.state.photo).toBe(true);
    await c.clock.run(1000);
    expect(cam.state.photo).toBe(false);
  });
  it('offers every setting the unit has, shows what it reports, and sets every value', async () => {
    const c = connect({ kind: 'camera' });
    void c.s.start();
    await c.clock.run(15000);
    const cam = c.s.camera!;
    expect(cam.shown().map((x) => x.key)).toEqual(['mode', 'quality', 'stabilize', 'audio', 'incident', 'gps', 'speed', 'clock']);
    expect(cam.choice('quality')?.name).toBe('4K · 30');
    expect(cam.choice('mode')?.name).toBe('Off');
    expect(cam.isOn('stabilize')).toBe(false);
    expect(cam.isOn('audio')).toBe(true);
    for (const st of CAMERA_SETTINGS) {
      if (st.pushed) continue;
      for (const ch of st.choices) {
        const p = cam.set(st.key, ch.value); await c.clock.run(60); expect(await p).toBe(true);
        expect(cam.state.values[st.key], `${st.key} ${ch.name}`).toBe(ch.value);
      }
    }
    expect(c.unit.seen).toContain('write 2f11 0c0003');
    expect(c.unit.seen).toContain('write 3112 02');
    expect(c.unit.seen).toContain('write 3106 04');
    // A value not known is never sent.
    expect(await cam.set('quality', 0x07)).toBe(false);
    expect(await cam.set('mode', 0x05)).toBe(false);
  });
  it('a camera without a setting does not offer it', async () => {
    const c = connect({ kind: 'camera' });
    (c.unit as unknown as { chars: string[] }).chars.splice(c.unit.chars.findIndex((x) => x.startsWith('abd23139')), 1);
    const s2 = new GarminUnit(c.unit.port, c.clock, c.unit.chars, {});
    c.unit.deliver = (ch, b) => s2.take(ch, b);
    void s2.start();
    await c.clock.run(15000);
    expect(s2.camera!.shown().map((x) => x.key)).not.toContain('incident');
  });
  it('on radar activity: tells the camera when a vehicle is behind and when the road is clear, on change only', async () => {
    const c = connect({ kind: 'camera' });
    void c.s.start();
    await c.clock.run(15000);
    const cam = c.s.camera!;
    // Not in that mode: nothing is sent.
    void cam.radar(true); await c.clock.run(30);
    expect(c.unit.radarSaid).toEqual([]);
    const p = cam.set('mode', 0x02); await c.clock.run(60); await p;
    void cam.radar(false); await c.clock.run(30);
    expect(c.unit.radarSaid).toEqual([0x01]);
    void cam.radar(false); await c.clock.run(30);
    expect(c.unit.radarSaid).toEqual([0x01]);
    void cam.radar(true); await c.clock.run(60);
    expect(c.unit.radarSaid).toEqual([0x01, 0x03]);
    expect(cam.state.radarRecording).toBe(true);
    expect(cam.recording).toBe(true);
    void cam.radar(false); await c.clock.run(4000);
    expect(c.unit.radarSaid).toEqual([0x01, 0x03, 0x01]);
    expect(cam.recording).toBe(false);
    // No radar connected: nothing.
    void cam.radar(undefined); await c.clock.run(30);
    expect(c.unit.radarSaid).toEqual([0x01, 0x03, 0x01]);
  });
  it('sets the speed unit and the date and time formats from Cockpit\'s settings and the phone\'s region', async () => {
    const { phoneFormats } = await import('./camera');
    expect(phoneFormats(true, 'en-US')).toEqual({ imperial: true, hour12: true, dateOrder: 'mdy' });
    expect(phoneFormats(false, 'en-GB')).toEqual({ imperial: false, hour12: false, dateOrder: 'dmy' });
    expect(phoneFormats(false, 'sv-SE').dateOrder).toBe('ymd');
    const c = connect({ kind: 'camera' });
    void c.s.start();
    await c.clock.run(15000);
    await c.s.camera!.pushFormats(phoneFormats(false, 'en-GB'));
    await c.clock.run(50);
    expect(c.unit.values['310a']).toBe(0x00);
    expect(c.unit.values['310c']).toBe(0x00);
    expect(c.unit.values['310b']).toBe(0x02);
    // A date order the camera does not have leaves its own.
    await c.s.camera!.pushFormats({ imperial: true, hour12: true });
    await c.clock.run(50);
    expect(c.unit.values['310b']).toBe(0x02);
    expect(c.unit.values['310a']).toBe(0x01);
  });
});

describe('reading a unit\'s list of modes', () => {
  it('takes the types in order and stops at the end mark', () => {
    const r = readModes(Uint8Array.from([0x20, 0x06, 0x01, 0x09, 0x05, 0x11, 0x12, 0x14, 0x13, 0x1f, 0xff, 0xfe, 0, 0]))!;
    expect(r.light).toBe(9);
    expect(r.modes.map((m) => m.mode)).toEqual([1, 2, 3, 4, 5]);
    expect(readModes(Uint8Array.from([0x20, 0x06, 0x01, 0x08, 0x05, 0x10, 0x55, 0xfe]))!.modes[1].name).toBe('Mode 2');
    expect(readModes(Uint8Array.from([0x20, 0x07, 0x01]))).toBeUndefined();
  });
  it('is asked of the control point as the units expect', () => { expect(CONTROL_IO).toMatch(/^6a4e2f11/); });
});

describe('the phone\'s messages, byte for byte as Garmin\'s app sent them', () => {
  const hex = (b: Uint8Array | number[]) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  it('the configuration and the three protobuf requests', async () => {
    const { PHONE_CONFIGURATION, FIRST_REQUEST, SECOND_REQUEST, thirdRequest } = await import('./gfdi');
    expect(hex(PHONE_CONFIGURATION)).toBe('0c080000000000000080140084');
    expect(hex(FIRST_REQUEST)).toBe('6a054203820100');
    expect(hex(SECOND_REQUEST)).toBe('da02064a0432020803');
    // With a made-up unit id in place of the real one.
    const id = Array.from({ length: 18 }, (_, i) => (i === 0 ? 0x09 : i === 9 ? 0x11 : i));
    expect(hex(thirdRequest(Uint8Array.from(id)))).toBe(`da021e0a1c0a140a12${hex(id)}100118002000`);
  });
  it('the time, five hours behind UTC in winter', async () => {
    const { timeResponse } = await import('./gfdi');
    const offset = (ms: number) => { const d = new Date(ms); const y = d.getUTCFullYear(); return ms >= Date.UTC(y, 2, 14, 7) && ms < Date.UTC(y, 10, 7, 6) ? -240 : -300; };
    const at = (0x4583277c + 631065600) * 1000;
    const r = timeResponse({ type: MSG.TIME, num: 3, body: Uint8Array.from([0x12, 0x34, 0x56, 0x78]) }, at, offset);
    expect(hex(r.body)).toBe('bc1300123456787c278345b0b9fffff0eef845e0a53247');
  });
});

describe('the addendum of 14 Dec, night', () => {
  it('Di2 "Camera: recording on/off" goes to Continuous and back to the mode before, On radar activity included', async () => {
    const { nextRecordingMode, RECORDING_MODE: M } = await import('./camera');
    let st = nextRecordingMode(M.radar, undefined);
    expect(st.mode).toBe(M.continuous);
    st = nextRecordingMode(M.continuous, st.before);
    expect(st.mode).toBe(M.radar);
    st = nextRecordingMode(M.off, undefined);
    expect(st.mode).toBe(M.continuous);
    expect(nextRecordingMode(M.continuous, st.before).mode).toBe(M.off);
    // Continuous to begin with: off, then on again.
    expect(nextRecordingMode(M.continuous, undefined).mode).toBe(M.off);
  });
  it('has the three camera jobs for Di2 buttons, in the approved words', async () => {
    const { DI2_JOBS } = await import('./di2');
    const words = DI2_JOBS.map(([, w]) => w);
    expect(words).toEqual(expect.arrayContaining(['Camera: photo', 'Camera: recording on/off', 'Camera: clip start/stop']));
    expect(words.join(' ')).not.toMatch(/save video|record on\/off/i);
  });
  it('puts Off last on every light, the others in the light\'s own order', async () => {
    const { offLast, TAIL_MODES, VUE_MODES } = await import('./radar');
    expect(offLast(TAIL_MODES).map((m) => m.name)).toEqual(['Max solid', 'Peloton', 'Night flash', 'Day flash', 'Off']);
    expect(offLast(VUE_MODES).map((m) => m.name)).toEqual(['High', 'Medium', 'Low', 'Night flash', 'Day flash', 'Off']);
    expect(offLast([{ mode: 0, name: 'Off' }, { mode: 5, name: 'Low' }, { mode: 1, name: 'High' }]).map((m) => m.name)).toEqual(['Low', 'High', 'Off']);
  });
  it('gives "Now" a tone of its own', async () => {
    const { RADAR_TONES } = await import('../engine/radarMoments');
    const key = (t: ReadonlyArray<readonly number[]>) => JSON.stringify(t);
    expect(RADAR_TONES.now.length).toBeGreaterThan(0);
    for (const k of ['spotted', 'closing', 'closingFast', 'clear'] as const) expect(key(RADAR_TONES.now)).not.toBe(key(RADAR_TONES[k]));
  });
  it('words the camera as recording and clips, never "save video"', async () => {
    const fs = await import('node:fs');
    const src = ['../ui/RideMenus.tsx', '../ui/Devices.tsx', '../ui/devicesLogic.ts'].map((f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
    expect(src).toMatch(/Record clip/); expect(src).toMatch(/Stop clip/); expect(src).toMatch(/'Recording'/);
    expect(src).not.toMatch(/[Ss]ave video/);
  });
});
