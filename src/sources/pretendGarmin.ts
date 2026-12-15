/**
 * Pretend Garmin units (brief of 14 Dec, part 9): a radar with a tail light (as a RearVue 820 behaves) and a camera
 * light (as a Varia Vue behaves), built from the exchanges of Garmin's own app with the rider's units. Every identifier
 * here is made up: serial numbers, names and the unit's id are not the real ones. They answer as the units were seen to
 * answer, and can be told to misbehave as real units sometimes do (a repeated frame, a refused write until paired, a
 * busy channel pair, a control point that stops answering, a fuller stream that never starts). Used by the tests, and
 * by the simulated ride's pretend camera light.
 */
import { MSG, cobsDecode, cobsEncode, decodeMessage, encodeMessage, pbBytes, pbInt, protobufMessage, readProtobufMessage, response, type Message } from './gfdi';
import { CLIENT_ID, MGMT, Reliable, type Timers } from './mlr';
import { BATTERY, CONTROL_EVENTS, CONTROL_IO, CONTROL_STATE, G, INFO, RADAR_FULL, RADAR_STREAM, type Port } from './garmin';
import { CAM } from './camera';

export interface PretendOptions {
  kind: 'radar' | 'camera';
  /** Channel pairs (0 to 3) the unit offers, and those held by something else (they do not answer). */
  pairs?: number[]; busy?: number[];
  /** The phone and unit are not paired yet: the first protected step is refused until iOS pairs. */
  unpaired?: boolean;
  /** The unit has forgotten the phone: every protected step is refused. */
  bondGone?: boolean;
  /** The unit sends its first device message twice before the phone answers (seen on a reconnection). */
  repeatFirst?: boolean;
  /** The control point never answers. */
  controlDead?: boolean;
  /** The fuller radar stream never starts. */
  fullDead?: boolean;
  /** A made-up 16-byte id the unit gives in its answer to the second protobuf request. */
  unitId?: number[];
}

const MADE_UP_ID = [0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88, 0x99, 0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff, 0x01];
const text = (s: string) => [s.length, ...Array.from(s, (c) => c.charCodeAt(0))];

export class PretendUnit {
  readonly chars: string[];
  /** Everything the phone did, in order, for the tests to check. */
  readonly seen: string[] = [];
  /** What the unit received of the phone's device messages. */
  readonly messages: Message[] = [];
  /** The phone's frames on the channel, and how many repeats the unit sent. */
  frames = 0;
  modeIndex: number;
  brake = 0x04;
  clip = false;
  stabilize = 0x02;
  radarRecording = false;
  /** What the phone told the camera about the radar ("0D 00 xx"), in order. */
  radarSaid: number[] = [];
  values: Record<string, number> = { '3106': 0x09, '3112': 0x00, '3101': 0x01, '3139': 0x01, '3107': 0x01, '3108': 0x01, '3109': 0x01, '310a': 0x01, '310b': 0x01, '310c': 0x01 };
  private paired: boolean;
  private link?: Reliable;
  private handle = 7;
  private buf: number[] = [];
  private num = 0;
  private listening = new Set<string>();
  private streamTimer?: () => void;
  deliver: (c: string, b: Uint8Array) => void = () => undefined;
  fault: (c: string, op: string, code: number) => void = () => undefined;

  constructor(readonly o: PretendOptions, private readonly t: Timers) {
    const pairs = o.pairs ?? (o.kind === 'radar' ? [0, 1, 2] : [0, 1]);
    this.chars = [...pairs.flatMap((n) => [G(`282${n}`), G(`281${n}`)]), CONTROL_IO, CONTROL_STATE, CONTROL_EVENTS, BATTERY, ...Object.values(INFO)];
    if (o.kind === 'radar') this.chars.push(RADAR_STREAM, RADAR_FULL);
    else this.chars.push(...['3101', '3102', '3103', '3104', '3105', '3106', '3107', '3108', '3109', '310a', '310b', '310c', '3111', '3112', '3113', '3115', '3139'].map(CAM));
    this.paired = !o.unpaired && !o.bondGone;
    this.modeIndex = o.kind === 'radar' ? 4 : 0;
  }

  private send(c: string, b: Uint8Array): void { this.t.after(3, () => this.deliver(c, b)); }
  private rxOf(tx: string): string { return tx.replace(/282(\d)-/, '281$1-'); }
  private pairOf(c: string): number { const m = /^6a4e28[12](\d)-/.exec(c); return m ? Number(m[1]) : -1; }
  private protected(c: string, op: string): boolean {
    if (this.paired) return true;
    this.fault(c, op, 5);
    // iOS pairs after the refusal (unless the unit has forgotten the phone).
    if (!this.o.bondGone) this.t.after(500, () => { this.paired = true; });
    return false;
  }

  /** A press of the unit's own button: the next mode, reported as the unit reports it. */
  pressButton(): void { this.modeIndex = (this.modeIndex + 1) % this.modes().length; this.report(); }

  private modes(): number[] { return this.o.kind === 'radar' ? [0x11, 0x12, 0x14, 0x13, 0x1f] : [0x10, 0x11, 0x12, 0x13, 0x14, 0x1f]; }
  private report(): void {
    const type = this.modes()[this.modeIndex];
    if (this.listening.has(CONTROL_STATE)) this.send(CONTROL_STATE, Uint8Array.from(this.o.kind === 'radar' ? [0x01, this.modeIndex, 0xff, type] : [0x01, this.modeIndex, type]));
  }

  readonly port: Port = {
    listen: async (c) => {
      this.seen.push(`listen ${c.slice(4, 8)}`);
      if (/^6a4e281/.test(c) && !this.protected(c, 'listen')) return;
      this.listening.add(c);
      if (c === CONTROL_STATE) this.report();
      if (c === RADAR_FULL && !this.o.fullDead) this.stream(c, [0x02, 0x10]);
      if (c === RADAR_STREAM) this.stream(c, [0x22]);
    },
    read: async (c) => {
      this.seen.push(`read ${c.slice(4, 8)}`);
      const v = c === BATTERY ? [0x5c] : c === INFO.serial ? Array.from('1234567890', (x) => x.charCodeAt(0)) : c === INFO.model ? Array.from('9999', (x) => x.charCodeAt(0)) : c === INFO.firmware ? Array.from('1.00', (x) => x.charCodeAt(0)) : undefined;
      const cam = /^abd2(31[0-9a-f]{2})-/.exec(c)?.[1];
      if (v) this.send(c, Uint8Array.from(v));
      else if (cam === '3111') this.send(c, Uint8Array.from([this.clip ? 1 : 0]));
      else if (cam === '3113') this.send(c, Uint8Array.from([this.radarRecording ? 1 : 0]));
      else if (cam === '3115') this.send(c, Uint8Array.from([0]));
      else if (cam && this.values[cam] != null) this.send(c, Uint8Array.from([this.values[cam]]));
    },
    write: async (c, b) => {
      const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
      this.seen.push(`write ${c.slice(4, 8)} ${hex}`);
      if (/^6a4e282/.test(c)) { this.channel(c, b); return; }
      if (c === CONTROL_IO) { this.control(b); return; }
      const cam = /^abd2(31[0-9a-f]{2})-/.exec(c)?.[1];
      if (cam === '3103') { this.clip = b[0] === 0x01; this.send(CAM('3111'), Uint8Array.from([this.clip ? 1 : 0])); }
      else if (cam === '3102') { this.send(CAM('3115'), Uint8Array.from([1])); this.t.after(800, () => this.send(CAM('3115'), Uint8Array.from([0]))); }
      else if (cam && this.values[cam] != null) { this.values[cam] = b[0]; this.send(CAM(cam), Uint8Array.from([b[0]])); }
    },
  };

  private stream(c: string, first: number[]): void {
    this.streamTimer?.();
    let n = 0;
    const tick = () => { if (!this.listening.has(c)) return; this.send(c, Uint8Array.from(c === RADAR_FULL ? [first[0], (first[1] + 0x10 * n++) & 0xff] : [(0x22 + n++) & 0xff])); this.streamTimer = this.t.after(120, tick); };
    this.streamTimer = this.t.after(150, tick);
  }

  private control(b: Uint8Array): void {
    if (this.o.controlDead) return;
    const ind = (x: number[]) => this.send(CONTROL_IO, Uint8Array.from(x));
    const radar = this.o.kind === 'radar';
    // The camera's own commands on the control point: stabilize video ("0C 00 [02|03]") and the radar's news ("0D 00 xx").
    if (b[0] === 0x0c && !radar) { if (b.length >= 3) this.stabilize = b[2]; ind([0x20, 0x0c, 0x01, 0x00, this.stabilize]); return; }
    if (b[0] === 0x0d && !radar) {
      this.radarSaid.push(b[2]);
      ind([0x20, 0x0d, 0x01, 0x00]);
      // A vehicle behind with the mode On radar activity: the camera records, and stops a while after the road clears.
      if (b[2] === 0x03 && this.values['3112'] === 0x02 && !this.radarRecording) { this.radarRecording = true; this.send(CAM('3113'), Uint8Array.from([1])); }
      if (b[2] === 0x01 && this.radarRecording) this.t.after(3000, () => { if (this.radarSaid[this.radarSaid.length - 1] === 0x01 && this.radarRecording) { this.radarRecording = false; this.send(CAM('3113'), Uint8Array.from([0])); } });
      return;
    }
    if (b[0] === 0x04 && radar) { if (b.length >= 3 && b[1] === 0x10) this.brake = b[2]; ind([0x20, 0x04, 0x01, 0x10, this.brake]); return; }
    if (b[0] === 0x06 && b[2] === 0x05) {
      const mine = radar ? 0x09 : 0x08;
      if (b[1] === mine) ind([0x20, 0x06, 0x01, mine, 0x05, ...this.modes(), ...(radar ? [0xff] : []), 0xfe, ...(radar ? Array(8).fill(0) : [])]);
      return;
    }
    if (b[0] === 0x07 && b[1] === 0x00) {
      const n = b[2];
      if (n < 1 || n > this.modes().length) { ind([0x20, 0x07, 0x02]); return; }
      ind([0x20, 0x07, 0x01, radar ? n : (n % this.modes().length) + 1]);
      this.modeIndex = n - 1;
      this.t.after(20, () => this.report());
    }
  }

  // ── the multi-link channel ──

  private channel(tx: string, b: Uint8Array): void {
    const pair = this.pairOf(tx), rx = this.rxOf(tx);
    if ((this.o.busy ?? []).includes(pair)) return;
    if (b[0] === 0) {
      if (b[1] === MGMT.CLOSE_ALL) { this.send(rx, Uint8Array.from([0, MGMT.ALL_CLOSED, ...CLIENT_ID, 0, 0, 1])); return; }
      if (b[1] === MGMT.REGISTER) {
        const service = b[10] | (b[11] << 8);
        // Service 0x0016 is not one the phone should ask for; this unit gives no handle for it.
        if (service === 0x0016) { this.send(rx, Uint8Array.from([0, MGMT.REGISTERED, ...CLIENT_ID, b[10], b[11], 1, 0, 0])); return; }
        const reliable = b[12] === 2;
        const handle = service === 0x0004 ? 0x46 : this.o.kind === 'radar' ? 0x87 : 0x82;
        this.send(rx, Uint8Array.from([0, MGMT.REGISTERED, ...CLIENT_ID, b[10], b[11], 0, handle, reliable ? 1 : 0, reliable ? 0 : 2]));
        if (reliable) {
          this.handle = handle & 7;
          this.link = new Reliable(this.handle, (f) => this.send(rx, f), (p) => this.payload(p), this.t);
          if (service === 0x0001) {
            this.say({ type: MSG.DEVICE_INFO, body: this.deviceInfo() });
            // Seen on a reconnection: the same first frame again, a second later, before the phone answered.
            if (this.o.repeatFirst) this.t.after(1000, () => { if (!this.messages.length) this.send(rx, this.firstFrame!); });
          }
        }
      }
      return;
    }
    this.frames++;
    this.link?.frame(b);
  }
  private firstFrame?: Uint8Array;
  private say(m: Message): void {
    const coded = cobsEncode(encodeMessage(m));
    this.link!.post(coded);
    // The first frame the unit sends is kept, so it can be sent again as is.
    if (!this.firstFrame) this.firstFrame = Uint8Array.from([0x80 | (this.handle << 4), 0x00, ...coded]);
  }
  private payload(p: Uint8Array): void {
    if (this.o.kind === 'camera') { if (p.length === 6) this.link!.post(Uint8Array.from([0, 0, 0])); return; }
    for (const x of p) {
      if (x !== 0) { this.buf.push(x); continue; }
      if (!this.buf.length) continue;
      const m = decodeMessage(cobsDecode(Uint8Array.from(this.buf)));
      this.buf = [];
      if (m) { this.messages.push(m); this.answer(m); }
    }
  }
  private unitNum(): number { const n = this.num; this.num = (this.num + 1) & 0x7f; return n; }
  private deviceInfo(): Uint8Array {
    // Made up: protocol 151, product 9999, unit number 1234567890, software 1.00, and a pretend name.
    return Uint8Array.from([151, 0, 0x0f, 0x27, 0xd2, 0x02, 0x96, 0x49, 100, 0, 0xa0, 0x0f, ...text('PretendRadar'), ...text('PretendRadar'), 0, 0, 0]);
  }
  private sync = 0;
  /** The unit's side of the device messages, as the units were seen to answer. */
  private answer(m: Message): void {
    const typeOf = (b: Uint8Array) => b[0] | (b[1] << 8);
    if (m.type === MSG.RESPONSE) {
      if (typeOf(m.body) === MSG.DEVICE_INFO) this.say({ type: MSG.CONFIGURATION, num: this.unitNum(), body: Uint8Array.from([0x0f, 0, 0, 0, 0, 0, 4, 0, 0, 0x80, 0x10, 0, 0x84, 2, 0, 0]) });
      return;
    }
    if (m.type === MSG.CONFIGURATION) { this.say(response(m)); return; }
    if (m.type === MSG.SYNC) {
      this.say(response(m, [0]));
      // After the first, the unit asks the time and asks a protobuf of its own.
      if (this.sync++ === 0) {
        this.say({ type: MSG.TIME, num: this.unitNum(), body: Uint8Array.from([0x12, 0x34, 0x56, 0x78]) });
        this.say({ type: MSG.PROTOBUF_REQUEST, num: this.unitNum(), body: protobufMessage(MSG.PROTOBUF_REQUEST, 0x0c, Uint8Array.from(pbBytes(13, pbBytes(14, [])))) });
      }
      return;
    }
    if (m.type === MSG.PROTOBUF_REQUEST) {
      const p = readProtobufMessage(m.body)!;
      this.say(response(m, [p.id & 0xff, p.id >> 8, 0, 0, 0, 0, 0, 0]));
      const id = this.o.unitId ?? MADE_UP_ID;
      const f = p.data[0];
      const reply = f === 0x6a ? pbBytes(13, pbBytes(9, [...pbInt(2, 1), ...pbBytes(16, pbInt(2, 1))]))
        : p.data.length < 12 ? pbBytes(43, pbBytes(10, [...pbInt(1, 0), ...pbInt(3, 4), ...pbBytes(4, [...pbBytes(1, [0x09, ...id.slice(0, 8), 0x11, ...id.slice(8)]), ...pbBytes(2, pbInt(1, 3)), ...pbInt(3, 1083), ...pbInt(5, 4), ...pbInt(6, 1)])]))
          : pbBytes(43, pbBytes(2, [...pbInt(1, 0), ...pbInt(2, 0), ...pbInt(3, 4)]));
      this.say({ type: MSG.PROTOBUF_RESPONSE, num: this.unitNum(), body: protobufMessage(MSG.PROTOBUF_RESPONSE, p.id, Uint8Array.from(reply)) });
    }
  }
}
