/**
 * The middle of the app: it takes what the phone and the sensors report (or what a practice ride pretends), hands it
 * to the recorder in the order it happened, and tells the screens when there is something new to draw.
 */
import { Recorder, toRecord, type Live, type RideRecord } from './engine/recorder';
import { loadSettings, saveSettings, switchProfile, withProfiles, type Settings } from './settings';
import { SensorDecoder } from './sources/decode';
import { fromBase64, isNative, native, toBase64, type FoundSensor, type NativeEvent } from './sources/native';
import { LIGHT_MODE, LIGHT_SERVICE, RADAR_STREAM, RadarDecoder, type Vehicle } from './sources/radar';
import { PracticeRide } from './sources/sim';
import { clearLive, saveLive, saveRide } from './store/db';

export interface SensorState { id: string; name: string; connected: boolean; kinds: string[]; hr?: number; power?: number; cad?: number; wheelSpd?: number }

const POLL_MS = 250;

export class Hub {
  settings: Settings = loadSettings();
  rec: Recorder;
  live: Live;
  found: FoundSensor[] = [];
  bluetooth: 'on' | 'off' | 'denied' | 'unsupported' | 'unknown' = 'unknown';
  location: 'allowed' | 'denied' | 'restricted' | 'notAsked' | 'none' = 'notAsked';
  battery?: number;
  /** Vehicles behind, nearest in time first, from a rear radar. */
  vehicles: Vehicle[] = [];
  /** Each held light's mode and battery, by device id. */
  lights = new Map<string, { mode?: number; battery?: number }>();
  /** What each held device turned out to offer (radar, light, ...), by device id. */
  offers = new Map<string, string[]>();
  /** The device log: which device is being recorded, and what it has announced and sent. */
  logging?: string;
  log: string[] = [];
  private radars = new Map<string, RadarDecoder>();
  private wasBehind = false;
  private audio?: AudioContext;
  charging = false;
  private batteryFrom?: { level: number; at: number };
  /** A practice ride is running: pretend sensors, never mixed with a real ride. */
  practice = false;
  /** The route ridden so far, thinned for the map: [lat, lon, power zone or 0]. */
  track: Array<[number, number, number]> = [];

  private decoders = new Map<string, SensorDecoder>();
  private linked = new Set<string>();
  private listeners = new Set<() => void>();
  private timer?: number;
  private sim?: PracticeRide;
  private simFrom?: [number, number];
  private busy = false;
  private lastSave = 0;
  private lastTrackAt = 0;
  private lastDevice = 0;

  constructor() {
    this.rec = new Recorder(this.riderConfig());
    this.live = this.rec.live(Date.now());
  }

  private riderConfig() {
    const { ftp, maxHr, weightKg, autoPause } = this.settings;
    return { ftp, maxHr, weightKg, autoPause };
  }

  subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private tell() { this.listeners.forEach((fn) => fn()); }

  update(change: Partial<Settings>): void {
    this.settings = withProfiles({ ...this.settings, ...change });
    saveSettings(this.settings);
    if (change.keepAwake != null && this.rec.state !== 'idle') void native?.riding({ on: true, awake: change.keepAwake }).catch(() => undefined);
    this.rec.cfg = this.riderConfig();
    this.tell();
  }

  /** Change to another set of pages. */
  useProfile(id: string): void { this.settings = switchProfile(this.settings, id); saveSettings(this.settings); this.tell(); }

  /** Battery saver is on when the rider set it so, or by itself once the battery is under 30% and not charging. */
  get saving(): boolean {
    const m = this.settings.saver;
    return m === 'on' || (m === 'auto' && this.battery != null && this.battery < 0.3 && !this.charging);
  }
  /** Hours of battery left at the rate this ride has used it, once enough has been used to tell. */
  get hoursLeft(): number | undefined {
    const from = this.batteryFrom;
    if (!from || this.battery == null || this.charging) return undefined;
    const used = from.level - this.battery, hours = (Date.now() - from.at) / 3600000;
    return used >= 0.03 && hours > 0.15 ? this.battery / (used / hours) : undefined;
  }
  /** The screen's brightness, 0 to 1; a negative number hands it back to the iPhone. Also whether the top and bottom edges ask for a second swipe. */
  screen(o: { brightness?: number; holdEdges?: boolean }): void { void native?.screen(o).catch(() => undefined); }

  /** Begin listening: the regular look at what has arrived and, unless the welcome is still to ask for them itself, Bluetooth and the phone's position. */
  async begin(ask = true): Promise<void> {
    if (this.timer == null) {
      this.timer = window.setInterval(() => void this.poll(), POLL_MS);
      if (!native) { this.location = 'none'; return; }
      native.addListener('btFound', (e) => { this.found = e.devices; this.tell(); });
    }
    if (!native || !ask) return;
    await this.askBluetooth();
    await this.askLocation();
  }
  /** Bluetooth's state. The first time, iOS asks the rider's permission here. Sensors chosen before are reached for. */
  async askBluetooth(): Promise<void> {
    if (!native) return;
    try {
      this.bluetooth = (await native.btState()).state;
      // Asked for whatever Bluetooth's state: a sensor chosen before is reached for as soon as Bluetooth allows.
      for (const s of this.settings.sensors) void native.btUse({ id: s.id }).catch(() => undefined);
    } catch { this.bluetooth = 'unknown'; }
    this.tell();
  }
  /** The phone's position. The first time, iOS asks the rider's permission here. */
  async askLocation(): Promise<void> {
    if (!native) return;
    try { this.location = (await native.locStart()).allowed; } catch { this.location = 'denied'; }
    this.tell();
  }

  private async poll(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const now = Date.now();
      if (this.practice) {
        const s = (this.sim ??= new PracticeRide(this.settings.ftp, this.simFrom?.[0], this.simFrom?.[1])).step(now);
        this.rec.reading(s.t, s.reading);
        this.rec.fix(s.t, s.fix);
        this.rec.baro(s.t, s.baro);
        // A pretend vehicle comes up from behind every forty seconds or so.
        const cycle = (now / 1000) % 40;
        this.setVehicles(cycle < 13 ? [{ id: 1, dist: Math.round(140 - cycle * 11), closing: 11, eta: (140 - cycle * 11) / 11 }, ...(cycle > 4 && cycle < 11 ? [{ id: 2, dist: Math.round(160 - cycle * 9), closing: 9, eta: (160 - cycle * 9) / 9 }] : [])] : []);
      } else if (native) {
        const { events } = await native.drain();
        for (const e of events) this.take(e);
      }
      this.rec.advanceTo(Date.now());
      this.live = this.rec.live(Date.now());
      this.followTrack(now);
      if (this.rec.state !== 'idle' && !this.practice && now - this.lastSave > 30000) {
        this.lastSave = now;
        void saveLive(toRecord(this.rec)).catch(() => undefined);
      }
      if (native && now - this.lastDevice > 60000) {
        this.lastDevice = now;
        void native.device().then((d) => { this.battery = d.battery >= 0 ? d.battery : undefined; this.charging = d.charging; if (this.rec.state !== 'idle' && !this.batteryFrom && this.battery != null) this.batteryFrom = { level: this.battery, at: Date.now() }; }).catch(() => undefined);
      }
    } finally { this.busy = false; }
    this.tell();
  }

  private take(e: NativeEvent): void {
    if ((e.k === 'ble' || e.k === 'gatt' || e.k === 'kinds' || e.k === 'link') && this.logging === e.id) this.logLine(e);
    if (e.k === 'kinds') { this.offers.set(e.id, e.kinds); return; }
    if (e.k === 'gatt') return;
    if (e.k === 'ble' && e.c === RADAR_STREAM) {
      const r = this.radars.get(e.id) ?? new RadarDecoder();
      this.radars.set(e.id, r);
      this.linked.add(e.id);
      this.setVehicles(r.packet(fromBase64(e.d), e.t));
      return;
    }
    if (e.k === 'ble' && (e.c === LIGHT_MODE || (e.c === '2a19' && this.offers.get(e.id)?.includes('light')))) {
      const b = fromBase64(e.d), was = this.lights.get(e.id) ?? {};
      this.lights.set(e.id, e.c === LIGHT_MODE ? { ...was, mode: b[0] } : { ...was, battery: b[0] });
      this.linked.add(e.id);
      return;
    }
    if (e.k === 'ble' && e.c === '2a19') return;
    if (e.k === 'ble') {
      const d = this.decoders.get(e.id) ?? new SensorDecoder();
      this.decoders.set(e.id, d);
      this.linked.add(e.id);
      this.rec.reading(e.t, d.decode(e.c, fromBase64(e.d), e.t, this.settings.wheelMm / 1000));
    } else if (e.k === 'link') {
      if (e.on) this.linked.add(e.id); else { this.linked.delete(e.id); this.decoders.delete(e.id); }
      if (e.on && e.name) this.rename(e.id, e.name);
    } else if (e.k === 'loc') {
      this.rec.fix(e.t, e);
    } else if (e.k === 'baro') {
      this.rec.baro(e.t, e.rel);
    }
  }

  // ── radar, lights, and the device log ───────────────────────────────────

  private setVehicles(v: Vehicle[]): void {
    this.vehicles = v;
    const behind = v.length > 0;
    if (behind !== this.wasBehind && this.settings.radarSound) this.tone(behind);
    this.wasBehind = behind;
  }
  /** Two rising notes when a vehicle first appears behind; one low note when the road is clear again. */
  private tone(arriving: boolean): void {
    try {
      const a = (this.audio ??= new AudioContext());
      void a.resume();
      const note = (hz: number, at: number, len: number) => {
        const o = a.createOscillator(), g = a.createGain();
        o.frequency.value = hz; o.connect(g); g.connect(a.destination);
        g.gain.setValueAtTime(0.0001, a.currentTime + at); g.gain.exponentialRampToValueAtTime(0.5, a.currentTime + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + at + len);
        o.start(a.currentTime + at); o.stop(a.currentTime + at + len + 0.02);
      };
      if (arriving) { note(660, 0, 0.16); note(990, 0.18, 0.22); } else note(330, 0, 0.3);
    } catch { /* no sound on this device */ }
  }
  /** Tell a held light its mode. */
  setLight(id: string, mode: number): void {
    this.lights.set(id, { ...(this.lights.get(id) ?? {}), mode });
    void native?.btWrite({ id, service: LIGHT_SERVICE, characteristic: LIGHT_MODE, data: toBase64(Uint8Array.from([mode])) }).catch(() => undefined);
    this.tell();
  }
  /** Start or stop recording everything one device announces and sends. */
  async inspect(id: string | undefined): Promise<void> {
    const was = this.logging;
    if (was && was !== id) await native?.btInspect({ id: was, on: false, keep: this.settings.sensors.some((s) => s.id === was) }).catch(() => undefined);
    this.logging = id;
    if (id) { this.log = [`Antogo Ride device log · ${new Date().toISOString()} · device ${id}`]; await native?.btInspect({ id, on: true }).catch(() => undefined); }
    this.tell();
  }
  private logLine(e: NativeEvent): void {
    const at = new Date(e.t).toISOString().slice(11, 23);
    const hex = (b64: string) => Array.from(fromBase64(b64), (x) => x.toString(16).padStart(2, '0')).join(' ');
    const line = e.k === 'gatt' ? `${at} offers  ${e.s} / ${e.c}  [${e.p}]`
      : e.k === 'ble' ? `${at} data    ${e.s ?? ''} / ${e.c}  ${hex(e.d)}`
      : e.k === 'kinds' ? `${at} kinds   ${e.kinds.join(', ') || 'none known'}`
      : e.k === 'link' ? `${at} ${e.on ? 'connected' : 'dropped'} ${e.on ? e.name ?? '' : ''}` : '';
    if (line && this.log.length < 20000) this.log.push(line);
  }
  /** Hand the device log to the iPhone's share sheet as a text file. */
  async shareLog(): Promise<void> {
    const bytes = new TextEncoder().encode(this.log.join('\n') + '\n');
    await native?.share({ files: [{ name: 'antogo-device-log.txt', data: toBase64(bytes) }] }).catch(() => undefined);
  }

  private followTrack(now: number): void {
    const l = this.live;
    if (l.state !== 'recording' || l.lat == null || l.lon == null || now - this.lastTrackAt < 2000) return;
    this.lastTrackAt = now;
    this.track.push([l.lat, l.lon, l.pZone ?? 0]);
  }

  private chartAt = 0;
  private chartData = { alt: [] as number[], pw: [] as number[] };
  /** The ride so far, thinned to what a chart can show. Worked out afresh every few seconds, not on every draw. */
  chart(): { alt: number[]; pw: number[] } {
    const now = Date.now();
    if (now - this.chartAt < 4000) return this.chartData;
    this.chartAt = now;
    const s = this.rec.samples, n = s.t.length, per = Math.max(1, Math.ceil(n / 170));
    const thin = (a: number[]) => { const out: number[] = []; for (let i = 0; i < n; i += per) { let sum = 0, c = 0; for (let j = i; j < Math.min(n, i + per); j++) if (!Number.isNaN(a[j])) { sum += a[j]; c++; } out.push(c ? sum / c : NaN); } return out; };
    this.chartData = { alt: thin(s.alt), pw: thin(s.pw) };
    return this.chartData;
  }

  // ── sensors ──────────────────────────────────────────────────────────────

  sensors(): SensorState[] {
    return this.settings.sensors.map((s) => {
      const d = this.decoders.get(s.id);
      return { id: s.id, name: s.name, connected: this.linked.has(s.id), kinds: [...new Set<string>([...(d ? d.kinds : []), ...(this.offers.get(s.id) ?? []).filter((k) => k === 'radar' || k === 'light')])], ...(this.linked.has(s.id) ? d?.last : {}) };
    });
  }
  private rename(id: string, name: string): void {
    const known = this.settings.sensors.find((s) => s.id === id);
    if (known && !known.name && name) this.update({ sensors: this.settings.sensors.map((s) => (s.id === id ? { ...s, name } : s)) });
  }
  async scan(on: boolean, all = false): Promise<void> {
    if (!native) return;
    this.found = [];
    try {
      if (on) { this.bluetooth = (await native.btState()).state; if (this.bluetooth === 'on') await native.btScan({ all }); }
      else await native.btStopScan();
    } catch { /* the screen shows Bluetooth's state */ }
    this.tell();
  }
  async useSensor(s: FoundSensor): Promise<void> {
    if (!this.settings.sensors.some((k) => k.id === s.id)) this.update({ sensors: [...this.settings.sensors, { id: s.id, name: s.name }] });
    await native?.btUse({ id: s.id }).catch(() => undefined);
  }
  async forgetSensor(id: string): Promise<void> {
    this.update({ sensors: this.settings.sensors.filter((s) => s.id !== id) });
    this.linked.delete(id);
    this.decoders.delete(id);
    await native?.btDrop({ id }).catch(() => undefined);
  }

  // ── the ride ─────────────────────────────────────────────────────────────

  startRide(practice = false): void {
    // A practice ride sets off from where the phone is, when the phone knows.
    this.simFrom = this.live.lat != null && this.live.lon != null ? [this.live.lat, this.live.lon] : undefined;
    this.practice = practice;
    this.sim = undefined;
    if (practice) this.rec = new Recorder(this.riderConfig());
    this.track = [];
    this.chartAt = 0;
    this.rec.start(Date.now());
    // Started from a tap, which is when a phone lets an app make sound: the radar's tones are readied here.
    try { this.audio ??= new AudioContext(); void this.audio.resume(); } catch { /* no sound */ }
    this.lastSave = Date.now();
    this.batteryFrom = this.battery != null ? { level: this.battery, at: Date.now() } : undefined;
    void native?.riding({ on: true, awake: this.settings.keepAwake }).catch(() => undefined);
    this.screen({ holdEdges: true });
    this.tell();
  }
  pause(): void { this.rec.pause(Date.now()); this.tell(); }
  resume(): void { this.rec.resume(Date.now()); this.tell(); }
  lap(): void { this.rec.markLap(Date.now()); this.tell(); }

  /** The ride is over. A real ride is kept on the phone, unless the rider chose to discard it; a practice ride is only shown. */
  async endRide(keep = true): Promise<RideRecord> {
    this.rec.stop(Date.now());
    const record = toRecord(this.rec);
    const wasPractice = this.practice;
    void native?.riding({ on: false }).catch(() => undefined);
    this.screen({ brightness: -1, holdEdges: false });
    this.batteryFrom = undefined;
    if (keep && !wasPractice && record.samples.t.length > 0) await saveRide(record).catch(() => undefined);
    await clearLive().catch(() => undefined);
    this.practice = false;
    this.sim = undefined;
    this.vehicles = [];
    this.wasBehind = false;
    // A fresh recorder, so nothing of this ride (or of a practice ride) carries into the next.
    this.rec = new Recorder(this.riderConfig());
    this.tell();
    return wasPractice ? { ...record, name: 'Practice ride' } : record;
  }
}

export const hub = new Hub();
export { isNative };
