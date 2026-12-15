/**
 * Garmin Varia units, done properly (brief of 14 Dec, part 7): the connection is held the way Garmin's own Varia app
 * holds it, and each job the unit does stands alone: radar warnings, a light, a camera. A failure in one never drops or
 * restarts another.
 *
 * Written from the exchanges of Garmin's own app with the rider's units, and from the public write-up of the protocol
 * (gadgetbridge.org, "Garmin protocol"), read for facts only; the code is Antogo's own. Nothing here is a fixed
 * recording: every message is built from what the unit said, and every step waits for the unit's answer (with a time
 * limit), never for a set time.
 *
 * The order, as Garmin's app does it: listen on one of the unit's channel pairs that is free; close all; register
 * service 0x0004; then either the device messages (service 0x0001, reliable: the unit says who it is, the phone
 * answers, the two exchange their configurations, a few protobuf requests, and the time) or, on a camera, service
 * 0x0018; then the battery, the control point (2F11, written with a reply and answered by indication), its state
 * (2F14), and the radar's fuller stream (3204). Service 0x0016 is never asked for, and the unit's description
 * (0x2018) is not read.
 */
import { CAMERA, CameraLink, cameraChar } from './camera';
import { MSG, PHONE_CONFIGURATION, SECOND_REQUEST, FIRST_REQUEST, fieldAt, garminTime, infoResponse, protobufAck, protobufMessage, readProtobufMessage, readUnitInfo, response, thirdRequest, timeResponse, u32, type Message, type UnitInfo } from './gfdi';
import { MessageChannel, Reliable, closeAll, isAllClosed, register, registered, type Timers } from './mlr';

export const G = (tail: string) => `6a4e${tail}-667b-11e3-949a-0800200c9a66`;
export const SETUP = G('2800'), CONTROL = G('2f00'), CONTROL_IO = G('2f11'), CONTROL_EVENTS = G('2f12'), CONTROL_STATE = G('2f14');
export const RADAR_SERVICE = G('3200'), RADAR_STREAM = G('3203'), RADAR_FULL = G('3204');
export const BATTERY_SERVICE = '180f', BATTERY = '2a19', INFO_SERVICE = '180a';
export const INFO = { serial: '2a25', model: '2a24', firmware: '2a26' } as const;
/** The channel pairs a unit may offer, in the order they are tried: the phone writes on 28 2x, the unit answers on 28 1x. */
export const CHANNEL_PAIRS: Array<[string, string]> = [0, 1, 2, 3].map((n) => [G(`282${n}`), G(`281${n}`)]);

export const GARMIN = {
  /** How long each answer is waited for (ms) before the step is tried again or passed over. */
  answerMs: 2500,
  /** The fuller radar stream is given this long (ms) to start; then the plain stream is asked for instead. */
  fullStreamMs: 5000,
  /** A light whose control point does not answer is tried again this often (ms), quietly. */
  lightRetryMs: 5000,
  /** A refused write (the bond not yet made) is tried again after this long (ms), at most this many times. */
  pairRetryMs: 2000, pairTries: 6,
} as const;

/** This app, as the unit is told it (as before 14 Dec). */
export const WHO = { name: 'Antogo Cockpit', maker: 'Apple', model: 'iPhone' };

/** What a unit session needs of the phone. Service is found from the characteristic by the phone's side. */
export interface Port {
  write(c: string, bytes: Uint8Array, noReply?: boolean): Promise<void>;
  listen(c: string): Promise<void>;
  read(c: string): Promise<void>;
}

/** What a session tells the rest of the app. */
export interface UnitEvents {
  /** The light's modes as the unit lists them, and the mode it is in (from its own reports). */
  light?(l: { modes: Array<{ mode: number; name: string }>; mode?: number }): void;
  /** The light's control point is not answering (true), or answers again (false). */
  lightTrouble?(on: boolean): void;
  /** The radar's stream in use: the fuller one, or the plain one when the fuller one did not start. */
  radarStream?(c: string): void;
  /** The camera's state, as the unit reports it. */
  camera?(): void;
  /** The brake light's pattern as the unit reports it: 'solid' or 'flashing'. */
  brake?(p: BrakePattern): void;
  /** The bond is gone on the unit: the rider must pair it again. */
  pairAgain?(): void;
  /** Each name the unit gives itself when it says what it is (type 5024), for the app to take one that makes a name cut
   *  short whole. Nothing is assumed about which of its names is which. */
  named?(name: string): void;
  /** A line for the device log. */
  log?(line: string): void;
}

/** Each light's modes: their names, by which light (the second byte of the unit's list) and the type the unit gives
 *  each. 0x09, the radar's tail light, from the rider's own notes of 14 Dec; 0x08, the camera light at the front, in
 *  the order the unit lists them, as Cockpit has named them since 6 Dec. A type not here is shown by its place. */
export const MODE_NAMES: Record<string, string> = {
  '09:11': 'Max solid', '09:12': 'Peloton', '09:14': 'Night flash', '09:13': 'Day flash', '09:1f': 'Off',
  '08:10': 'High', '08:11': 'Medium', '08:12': 'Low', '08:13': 'Night flash', '08:14': 'Day flash', '08:1f': 'Off',
};
/** Asking each light for its list of modes: the tail light (0x09) and the front light (0x08). */
export const LIGHT_IDS = [0x09, 0x08];
export const askModes = (light: number) => Uint8Array.from([0x06, light, 0x05]);
/** The modes in a list the unit gave: "20 06 01 <light> 05 <types…> FE". A mode is chosen by its place, from 1. */
export function readModes(b: Uint8Array): { light: number; modes: Array<{ mode: number; name: string; type: number }> } | undefined {
  if (b.length < 6 || b[0] !== 0x20 || b[1] !== 0x06 || b[2] !== 0x01) return undefined;
  const light = b[3], modes: Array<{ mode: number; name: string; type: number }> = [];
  for (let i = 5; i < b.length && b[i] !== 0xfe && b[i] !== 0xff; i++) {
    const type = b[i], n = modes.length + 1;
    modes.push({ mode: n, type, name: MODE_NAMES[`${light.toString(16).padStart(2, '0')}:${type.toString(16).padStart(2, '0')}`] ?? `Mode ${n}` });
  }
  return modes.length ? { light, modes } : undefined;
}
/** Set a light's mode: "07 00 NN", NN its place in the unit's list. */
export const setMode = (mode: number) => Uint8Array.from([0x07, 0x00, mode]);
/** The mode the light is in, from its state report on 2F14: "01 <place from 0> …". */
export const modeReport = (b: Uint8Array): number | undefined => (b.length >= 3 && b[0] === 0x01 && b[1] < 0x20 ? b[1] + 1 : undefined);
/** The brake light's pattern: read with "04", set with "04 10 04" (solid) or "04 10 08" (flashing). */
export type BrakePattern = 'solid' | 'flashing' | 'off';
export const BRAKE = { read: Uint8Array.from([0x04]), solid: Uint8Array.from([0x04, 0x10, 0x04]), flashing: Uint8Array.from([0x04, 0x10, 0x08]), off: Uint8Array.from([0x04, 0x10, 0x00]) };
export const brakeReport = (b: Uint8Array): BrakePattern | undefined => (b.length >= 5 && b[0] === 0x20 && b[1] === 0x04 && b[2] === 0x01 && b[3] === 0x10 ? (b[4] === 0x08 ? 'flashing' : b[4] === 0x04 ? 'solid' : b[4] === 0x00 ? 'off' : undefined) : undefined);

const hexOf = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const MSG_NAME: Record<number, string> = { 5000: 'reply', 5024: 'device information', 5030: 'sync', 5043: 'protobuf request', 5044: 'protobuf reply', 5050: 'configuration', 5052: 'time' };

/** One Garmin unit, from connection to drop. */
export class GarminUnit {
  readonly has: Set<string>;
  readonly radar: boolean;
  readonly camera?: CameraLink;
  info?: UnitInfo;
  /** The channel pair in use, and how the device messages went: "done" when the whole exchange was answered. */
  pair?: [string, string];
  exchange: 'none' | 'running' | 'done' | 'partial' = 'none';
  /** The light: which one, its modes, the mode it reports, and whether its control point is answering. */
  lightId?: number;
  modes: Array<{ mode: number; name: string; type: number }> = [];
  mode?: number;
  trouble = false;
  brakePattern?: BrakePattern;
  stream?: string;
  private rx?: string;
  private mgmt: Array<(b: Uint8Array) => boolean> = [];
  private channels = new Map<number, { frame(b: Uint8Array): void }>();
  private inbox: Message[] = [];
  private waiters: Array<{ test: (m: Message) => boolean; done: (m?: Message) => void }> = [];
  private controlWaiters: Array<{ test: (b: Uint8Array) => boolean; done: (b?: Uint8Array) => void }> = [];
  private num = 0;
  private reqId = 0;
  private gone = false;
  private wanted?: number;
  private retry?: () => void;
  private refused = new Map<string, number>();
  private gfdi?: MessageChannel;
  private lastReport?: Uint8Array;

  constructor(private readonly port: Port, private readonly t: Timers, has: string[], private readonly ev: UnitEvents = {}) {
    this.has = new Set(has.map((c) => c.toLowerCase()));
    this.radar = this.has.has(RADAR_FULL) || this.has.has(RADAR_STREAM);
    if ([...this.has].some((c) => cameraChar(c))) this.camera = new CameraLink(port, () => this.ev.camera?.(), (l) => this.log(l), (b) => this.control(b));
  }

  private log(line: string): void { this.ev.log?.(line); }
  private wait(ms: number): Promise<void> { return new Promise((done) => { this.t.after(ms, done); }); }
  private say(c: string, b: Uint8Array, noReply = false): Promise<void> {
    this.log(`sent    ${c.slice(4, 8)}  ${hexOf(b)}`);
    return this.port.write(c, b, noReply).catch(() => undefined);
  }

  /** Is the characteristic part of this unit? */
  owns(c: string): boolean { return this.has.has(c.toLowerCase()); }

  /** The whole connection, in Garmin's app's order. Never throws: what fails is passed over, the rest goes on. */
  async start(): Promise<void> {
    try {
      await this.openChannel();
      if (this.pair) {
        if (this.camera) await this.openCameraChannel(); else await this.deviceMessages();
      }
      if (this.gone) return;
      if (this.has.has(BATTERY)) { await this.port.listen(BATTERY).catch(() => undefined); await this.port.read(BATTERY).catch(() => undefined); }
      for (const c of Object.values(INFO)) if (this.has.has(c)) await this.port.read(c).catch(() => undefined);
      for (const c of [CONTROL_EVENTS, CONTROL_IO, CONTROL_STATE]) if (this.has.has(c)) await this.port.listen(c).catch(() => undefined);
      if (this.radar) void this.radarStreams();
      if (this.camera) await this.camera.open(this.has, this.t.now());
      if (this.has.has(CONTROL_IO)) await this.lightStart();
    } catch { /* the unit went out of reach; it is greeted afresh when it returns */ }
  }

  /** Listen on the first channel pair the unit has that answers "close all". */
  private async openChannel(): Promise<void> {
    for (const [tx, rx] of CHANNEL_PAIRS) {
      if (!this.has.has(tx) || !this.has.has(rx) || this.gone) continue;
      await this.listenGuarded(rx);
      this.rx = rx; this.pair = [tx, rx];
      const ok = await this.mgmtAsk(closeAll(), isAllClosed);
      if (ok) { this.log(`channel ${tx.slice(4, 8)} / ${rx.slice(4, 8)}`); return; }
      this.pair = undefined; this.rx = undefined;
    }
    this.log('no channel answered');
  }

  /** Listen to a place; if the unit refuses until iOS has paired, iOS pairs and the listening is asked for again. */
  private async listenGuarded(c: string): Promise<void> {
    await this.port.listen(c).catch(() => undefined);
    for (let i = 0; i < GARMIN.pairTries && this.refused.has(c) && !this.gone; i++) {
      this.refused.delete(c);
      await this.wait(GARMIN.pairRetryMs);
      await this.port.listen(c).catch(() => undefined);
      await this.wait(200);
    }
    if (this.refused.has(c)) { this.log('the unit keeps refusing: the bond is gone'); this.ev.pairAgain?.(); }
  }

  /** The phone's side reports a refusal (an ATT error) or a lost bond. */
  fault(c: string | undefined, op: string, code: number, domain = ''): void {
    this.log(`refused ${op} ${c?.slice(4, 8) ?? ''} ${domain} ${code}`);
    // CoreBluetooth's "the peer removed pairing information" (14): the unit has forgotten this phone.
    if (op === 'link' && code === 14 && /CBError/i.test(domain)) { this.ev.pairAgain?.(); return; }
    // Insufficient authentication (5) or encryption (15): iOS pairs; the step is asked again.
    if (c && (code === 5 || code === 15)) this.refused.set(c.toLowerCase(), code);
  }

  private mgmtAsk(b: Uint8Array, test: (b: Uint8Array) => boolean): Promise<Uint8Array | undefined> {
    return new Promise((done) => {
      let over = false;
      const f = (x: Uint8Array) => { if (over || !test(x)) return false; over = true; stop(); done(x); return true; };
      this.mgmt.push(f);
      const stop = this.t.after(GARMIN.answerMs, () => { if (over) return; over = true; this.mgmt = this.mgmt.filter((g) => g !== f); done(undefined); });
      void this.say(this.pair![0], b, true);
    });
  }

  private async registerService(service: number, reliable: boolean): Promise<number | undefined> {
    const r = await this.mgmtAsk(register(service, reliable), (x) => registered(x)?.service === service);
    const a = r ? registered(r) : undefined;
    this.log(`service ${service.toString(16).padStart(4, '0')} ${a?.ok ? `handle ${a.handle}` : 'not given'}`);
    return a?.ok ? a.handle : undefined;
  }

  /** A camera: service 0x0004, then 0x0018 held open (its first frame as Garmin's app sends it), so the unit's own
   *  messages after a video is saved or a photo taken are acknowledged. */
  private async openCameraChannel(): Promise<void> {
    await this.registerService(0x0004, false);
    const h = await this.registerService(0x0018, true);
    if (h == null) return;
    const link = new Reliable(h, (f) => void this.say(this.pair![0], f, true), (p) => this.log(`camera channel ${hexOf(p)}`), this.t);
    this.channels.set(h, link);
    link.post(Uint8Array.from([0, 0, 0, 0, 0, 0]));
  }

  /** The device messages, as Garmin's app exchanges them at connection. */
  private async deviceMessages(): Promise<void> {
    await this.registerService(0x0004, false);
    const h = await this.registerService(0x0001, true);
    if (h == null) { this.exchange = 'partial'; return; }
    this.exchange = 'running';
    this.gfdi = new MessageChannel(h, (f) => void this.say(this.pair![0], f, true), (m) => this.message(m), this.t);
    this.channels.set(h, this.gfdi);
    const reply = (type: number, ms: number = GARMIN.answerMs) => this.next((m) => m.type === MSG.RESPONSE && m.body.length >= 2 && (m.body[0] | (m.body[1] << 8)) === type, ms);
    // The unit opens with who it is (answered in `message`) and its configuration; the phone sends its own.
    if (!(await this.next((m) => m.type === MSG.CONFIGURATION, GARMIN.answerMs * 2))) { this.exchange = 'partial'; return; }
    this.post({ type: MSG.CONFIGURATION, num: this.nextNum(), body: PHONE_CONFIGURATION });
    await reply(MSG.CONFIGURATION);
    let ok = !!(await this.protobuf(FIRST_REQUEST));
    // Twice, as Garmin's app sends it, each once the one before is answered.
    for (let i = 0; i < 2; i++) { this.post({ type: MSG.SYNC, num: this.nextNum(), body: Uint8Array.from([0x08, 0x00]) }); ok = !!(await reply(MSG.SYNC)) && ok; }
    const second = (await this.protobuf(SECOND_REQUEST)) ?? (await this.protobuf(SECOND_REQUEST));
    const id = second ? fieldAt(second, [43, 10, 4, 1]) : undefined;
    if (id) ok = !!(await this.protobuf(thirdRequest(id))) && ok;
    this.exchange = ok && !!id ? 'done' : 'partial';
    this.log(`device messages ${this.exchange}`);
  }

  private nextNum(): number { const n = this.num; this.num = (this.num + 1) & 0x7f; return n; }
  private post(m: Message): void {
    this.log(`message ${MSG_NAME[m.type] ?? m.type} ${hexOf(m.body)}`);
    this.gfdi?.postMessage(m);
  }

  /** Send a protobuf request and wait for the unit's protobuf reply to it. */
  private async protobuf(data: Uint8Array): Promise<Uint8Array | undefined> {
    const id = this.reqId++;
    this.post({ type: MSG.PROTOBUF_REQUEST, num: this.nextNum(), body: protobufMessage(MSG.PROTOBUF_REQUEST, id, data) });
    const r = await this.next((m) => m.type === MSG.PROTOBUF_RESPONSE && readProtobufMessage(m.body)?.id === id);
    return r ? readProtobufMessage(r.body)?.data : undefined;
  }

  /** The next message from the unit passing the test (kept ones first), or nothing once the time is up. */
  private next(test: (m: Message) => boolean, ms: number = GARMIN.answerMs): Promise<Message | undefined> {
    const i = this.inbox.findIndex(test);
    if (i >= 0) return Promise.resolve(this.inbox.splice(i, 1)[0]);
    return new Promise((done) => {
      const w = { test, done: (m?: Message) => { stop(); done(m); } };
      this.waiters.push(w);
      const stop = this.t.after(ms, () => { this.waiters = this.waiters.filter((x) => x !== w); done(undefined); });
    });
  }

  /** Every message from the unit is answered as Garmin's app answers it, then handed to whoever waits for it. */
  private message(m: Message): void {
    this.log(`unit    ${MSG_NAME[m.type] ?? m.type} ${hexOf(m.body)}`);
    if (m.type === MSG.DEVICE_INFO) { const info = readUnitInfo(m.body); this.info = info; this.post(infoResponse(m, WHO)); for (const n of info?.names ?? []) if (n.trim()) this.ev.named?.(n); }
    else if (m.type === MSG.CONFIGURATION) this.post(response(m));
    else if (m.type === MSG.TIME) this.post(timeResponse(m, this.t.now()));
    else if (m.type === MSG.PROTOBUF_REQUEST || m.type === MSG.PROTOBUF_RESPONSE) { const p = readProtobufMessage(m.body); this.post(protobufAck(m, p?.id ?? 0)); }
    else if (m.type !== MSG.RESPONSE) this.post(response(m));
    const w = this.waiters.find((x) => x.test(m));
    if (w) { this.waiters = this.waiters.filter((x) => x !== w); w.done(m); }
    else if (m.type !== MSG.DEVICE_INFO && m.type !== MSG.TIME) this.inbox.push(m);
    if (this.inbox.length > 40) this.inbox.shift();
  }

  /** The fuller radar stream as Garmin's app asks for it; the plain one, silently, if the fuller does not start. */
  private async radarStreams(): Promise<void> {
    if (this.has.has(RADAR_FULL)) {
      await this.port.listen(RADAR_FULL).catch(() => undefined);
      await this.wait(GARMIN.fullStreamMs);
      if (this.stream || this.gone) return;
    }
    if (this.has.has(RADAR_STREAM)) { this.log('the fuller stream did not start: the plain stream instead'); await this.port.listen(RADAR_STREAM).catch(() => undefined); }
  }
  /** The radar sent on a stream: that is the stream in use. */
  radarData(c: string): void {
    const s = c.toLowerCase();
    if (this.stream === s) return;
    if (this.stream === RADAR_FULL && s === RADAR_STREAM) return;
    this.stream = s;
    this.ev.radarStream?.(s);
  }

  /** Ask the control point and wait for its indication answering the same command. */
  private control(b: Uint8Array, ms: number = GARMIN.answerMs): Promise<Uint8Array | undefined> {
    return new Promise((done) => {
      const w = { test: (x: Uint8Array) => x.length >= 3 && x[0] === 0x20 && x[1] === b[0] && (b[0] !== 0x06 || x[3] === b[1]), done: (x?: Uint8Array) => { stop(); done(x); } };
      this.controlWaiters.push(w);
      const stop = this.t.after(ms, () => { this.controlWaiters = this.controlWaiters.filter((y) => y !== w); done(undefined); });
      void this.say(CONTROL_IO, b);
    });
  }

  /** The light: ask each light id for its modes and keep the one that lists them; then the brake pattern. */
  private async lightStart(): Promise<void> {
    // A light offering a brake light pattern answers "04"; any unit that does gets the row (not only a radar).
    { const r = await this.control(BRAKE.read, 1500); const p = r ? brakeReport(r) : undefined; if (p) { this.brakePattern = p; this.ev.brake?.(p); } }
    for (const id of LIGHT_IDS) {
      const r = await this.control(askModes(id), 1500);
      const list = r && r[2] === 0x01 ? readModes(r) : undefined;
      if (list) { this.lightId = list.light; this.modes = list.modes; break; }
    }
    const m = this.lastReport ? modeReport(this.lastReport) : undefined;
    if (m != null && m <= this.modes.length) this.mode = m;
    if (this.modes.length) this.ev.light?.({ modes: this.modes.map(({ mode, name }) => ({ mode, name })), mode: this.mode });
  }

  /** Bytes from the unit on one of its places. */
  take(c: string, b: Uint8Array): void {
    const ch = c.toLowerCase();
    if (ch === this.rx) {
      this.log(`frame   ${ch.slice(4, 8)}  ${hexOf(b)}`);
      if (b.length && b[0] === 0) { for (const f of this.mgmt) if (f(b)) { this.mgmt = this.mgmt.filter((g) => g !== f); break; } return; }
      const handle = (b[0] >> 4) & 7;
      this.channels.get(handle)?.frame(b);
      return;
    }
    if (ch === CONTROL_IO) {
      const w = this.controlWaiters.find((x) => x.test(b));
      if (w) { this.controlWaiters = this.controlWaiters.filter((x) => x !== w); w.done(b); }
      const p = brakeReport(b);
      if (p) { this.brakePattern = p; this.ev.brake?.(p); }
      return;
    }
    if (ch === CONTROL_STATE) {
      // The light's own report: also how a press of the unit's own button shows. It is followed. One that comes before
      // the list of modes is kept for when the list arrives.
      if (b[0] === 0x01) this.lastReport = b;
      const m = this.modes.length ? modeReport(b) : undefined;
      if (m != null && m <= this.modes.length && m !== this.mode) { this.mode = m; this.ev.light?.({ modes: this.modes.map(({ mode, name }) => ({ mode, name })), mode: m }); }
      return;
    }
    if (ch === RADAR_FULL || ch === RADAR_STREAM) { this.radarData(ch); return; }
    if (this.camera?.take(ch, b)) return;
  }

  /** Set the light's mode. If the control point does not answer, the light alone shows it cannot be controlled, and
   *  the mode is sent again quietly until it answers. */
  async setLight(mode: number): Promise<boolean> {
    this.wanted = mode;
    this.retry?.(); this.retry = undefined;
    const r = await this.control(setMode(mode));
    if (this.wanted !== mode || this.gone) return !!r;
    if (r && r[2] === 0x01) { if (this.trouble) { this.trouble = false; this.ev.lightTrouble?.(false); } return true; }
    if (!this.trouble) { this.trouble = true; this.ev.lightTrouble?.(true); }
    this.retry = this.t.after(GARMIN.lightRetryMs, () => { this.retry = undefined; if (this.wanted === mode && !this.gone) void this.setLight(mode); });
    return false;
  }

  /** The brake light's pattern: Solid, Flashing or Off (on the rear light's card, addendum part 6). */
  async setBrake(p: BrakePattern): Promise<boolean> {
    const r = await this.control(BRAKE[p]);
    const got = r ? brakeReport(r) : undefined;
    if (got) { this.brakePattern = got; this.ev.brake?.(got); }
    return !!got;
  }

  /** The unit has gone: every wait ends and nothing more is sent. */
  stop(): void {
    this.gone = true;
    this.retry?.();
    for (const w of this.waiters) w.done(undefined);
    for (const w of this.controlWaiters) w.done(undefined);
    this.waiters = []; this.controlWaiters = [];
    for (const c of this.channels.values()) { if (c instanceof MessageChannel) c.link.close(); else if (c instanceof Reliable) c.close(); }
  }
}

export { CAMERA, garminTime, u32 };
