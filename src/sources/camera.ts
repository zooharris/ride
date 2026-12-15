/**
 * A camera on a Garmin unit (brief of 14 Dec, part 8, and its addendum of 8:33 pm, approved by Todd). The camera is a
 * general kind; the Varia Vue is the first. Two things a camera does, in the words used everywhere:
 *  - Recording: the camera filming to its loop by itself, as its recording mode says (Off, Continuous, On radar activity).
 *  - A clip: footage that is kept. "Record clip" starts keeping (3103 01), "Stop clip" ends it (3103 80).
 * And a photo (3102 01).
 *
 * Driven by one table, CAMERA_SETTINGS: each setting's name, where it lives on the unit, and its choices or its on and
 * off values. A setting appears only when the connected unit has it, and shows the value the unit reports. Three
 * settings are never on a screen: the speed unit and the date and time formats, which Cockpit sets on the camera from
 * its own units setting and the phone's region. Nothing here starts or stops anything by itself.
 */
import type { Port } from './garmin';

export const cameraChar = (c: string): string | undefined => {
  const m = /^abd231([0-9a-f]{2})-81b1-4429-bc15-eb4869827151$/.exec(c.toLowerCase());
  return m ? `31${m[1]}` : undefined;
};
export const CAM = (short: string) => `abd2${short.toLowerCase()}-81b1-4429-bc15-eb4869827151`;

export interface CameraChoice { value: number; name: string; /** The short word on a button, where the name is long (14 Dec, late night). */ short?: string }
/** A setting: a choice among several (buttons), or a switch (on and off values). `c` is the camera's place for it;
 *  `control` marks one set through the unit's control point instead (its command byte). */
export interface CameraSetting {
  key: string; name: string; kind: 'choice' | 'switch';
  c?: string; control?: number;
  choices: CameraChoice[];
  /** For a switch: the values for on and off. */
  on?: number; off?: number;
  /** The heading it is listed under on the settings sheet. */
  group?: string;
  /** The short word on a switch, or the caption over a row of choices, on the Devices screen's Camera tab. */
  short?: string;
  /** Set by Cockpit from its own settings; never on a screen. */
  pushed?: boolean;
}
const sw = (key: string, name: string, c: string, group?: string, short?: string): CameraSetting => ({ key, name, kind: 'switch', c, on: 1, off: 0, choices: [{ value: 1, name: 'On' }, { value: 0, name: 'Off' }], group, short });

/** Every setting, in the order of the settings sheet. Values from the captures of 14 Dec named from Todd's notes. */
export const CAMERA_SETTINGS: CameraSetting[] = [
  { key: 'mode', name: 'Recording mode', short: 'Recording', kind: 'choice', c: '3112', choices: [{ value: 0x00, name: 'Off' }, { value: 0x01, name: 'Continuous' }, { value: 0x02, name: 'On radar activity', short: 'On radar' }] },
  { key: 'quality', name: 'Video quality', kind: 'choice', c: '3106', choices: [{ value: 0x09, name: '4K · 30', short: '4K 30' }, { value: 0x05, name: '1440p · 30', short: '1440p 30' }, { value: 0x02, name: '1080p · 30', short: '1080p 30' }, { value: 0x04, name: '1080p · 60', short: '1080p 60' }] },
  { key: 'stabilize', name: 'Stabilize video', short: 'Stabilize', kind: 'switch', control: 0x0c, on: 0x03, off: 0x02, choices: [{ value: 0x03, name: 'On' }, { value: 0x02, name: 'Off' }] },
  sw('audio', 'Record audio', '3101', undefined, 'Audio'),
  sw('incident', 'Incident recording', '3139'),
  sw('gps', 'GPS', '3108', 'Shown on the video'),
  sw('speed', 'My speed', '3107', 'Shown on the video'),
  sw('clock', 'Date and time', '3109', 'Shown on the video'),
  { key: 'speedUnit', name: 'Speed unit', kind: 'choice', c: '310a', pushed: true, choices: [{ value: 0x01, name: 'mph' }, { value: 0x00, name: 'km/h' }] },
  { key: 'dateFormat', name: 'Date format', kind: 'choice', c: '310b', pushed: true, choices: [{ value: 0x01, name: 'mm/dd/yyyy' }, { value: 0x02, name: 'dd/mm/yyyy' }, { value: 0x03, name: 'yyyy/mm/dd' }] },
  { key: 'timeFormat', name: 'Time format', kind: 'choice', c: '310c', pushed: true, choices: [{ value: 0x01, name: '12-hour' }, { value: 0x00, name: '24-hour' }] },
];

export const RECORDING_MODE = { off: 0x00, continuous: 0x01, radar: 0x02 } as const;

/** "Camera: recording on/off" (a Di2 job, addendum part 7): the next recording mode and what to remember. From
 *  Continuous, back to the mode before (Off if none); from any other mode, to Continuous, remembering it. So On radar
 *  activity goes to Continuous and back to On radar activity, and Off to Continuous and back to Off. */
export function nextRecordingMode(now: number | undefined, before: number | undefined): { mode: number; before: number | undefined } {
  if (now === RECORDING_MODE.continuous) return { mode: before ?? RECORDING_MODE.off, before: undefined };
  return { mode: RECORDING_MODE.continuous, before: now ?? RECORDING_MODE.off };
}

export const CAMERA = {
  /** A clip: write 01 to start keeping footage, 80 to stop; the unit reports 01 while keeping one, 00 when not. */
  clip: { c: '3103', start: 0x01, stop: 0x80, state: '3111' },
  /** Recording because of radar activity: the unit reports 01 while it is, 00 when not. */
  radarRecording: '3113',
  /** A photo: write 01; the unit reports 01 while taking it, then 00. */
  photo: { c: '3102', take: 0x01, state: '3115' },
  /** The unit's clock: the phone writes the time (Garmin's count of seconds, 4 bytes) at connection. */
  clock: '3104',
  /** On radar activity: tell the camera about the radar on its control point: "0D 00 03" a vehicle behind, "0D 00 01" clear. */
  radar: { behind: [0x0d, 0x00, 0x03], clear: [0x0d, 0x00, 0x01] },
} as const;

const GARMIN_EPOCH_S = 631065600;

/** A camera's state, as the unit reports it (never what was last tapped). */
export interface CameraState { clip?: boolean; radarRecording?: boolean; photo?: boolean; values: Record<string, number> }

/** The phone's own formats, for the settings Cockpit sets on the camera. */
export interface PhoneFormats { imperial: boolean; hour12: boolean; dateOrder?: 'mdy' | 'dmy' | 'ymd' }
/** The phone's region's 12 or 24 hour clock and date order, read from its own formatting of a date. */
export function phoneFormats(imperial: boolean, locale?: string): PhoneFormats {
  let hour12 = true, dateOrder: PhoneFormats['dateOrder'];
  try {
    const f = new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions() as { hourCycle?: string; hour12?: boolean };
    hour12 = f.hourCycle ? f.hourCycle === 'h11' || f.hourCycle === 'h12' : f.hour12 !== false;
    const order = new Intl.DateTimeFormat(locale, { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(2026, 11, 24)).filter((p) => p.type === 'year' || p.type === 'month' || p.type === 'day').map((p) => p.type[0]).join('');
    dateOrder = order === 'mdy' ? 'mdy' : order === 'dmy' ? 'dmy' : order === 'ymd' ? 'ymd' : undefined;
  } catch { /* the camera's own formats stay */ }
  return { imperial, hour12, dateOrder };
}

export class CameraLink {
  state: CameraState = { values: {} };
  /** The places this camera has, and whether its control point answered the stabilize setting. */
  private has = new Set<string>();
  private controls = new Set<number>();
  /** What was last told the camera about the radar (on change only). */
  private radarSaid?: 'behind' | 'clear';
  private formats?: PhoneFormats;
  constructor(
    private readonly port: Port,
    private readonly told: () => void,
    private readonly log: (l: string) => void,
    /** Ask the unit's control point; the answer, or nothing once the time is up. */
    private readonly control: (b: Uint8Array) => Promise<Uint8Array | undefined> = async () => undefined,
  ) {}

  /** At connection, as Garmin's app does: listen to every place that reports, read each once, and set the clock. */
  async open(has: Set<string>, now: number): Promise<void> {
    for (const c of has) { const s = cameraChar(c); if (s) this.has.add(s); }
    const reports = [CAMERA.clip.state, CAMERA.radarRecording, CAMERA.photo.state, ...CAMERA_SETTINGS.flatMap((s) => (s.c ? [s.c] : []))];
    for (const s of reports) if (this.has.has(s)) await this.port.listen(CAM(s)).catch(() => undefined);
    for (const s of reports) if (this.has.has(s)) await this.port.read(CAM(s)).catch(() => undefined);
    if (this.has.has(CAMERA.clock)) {
      const t = Math.floor(now / 1000) - GARMIN_EPOCH_S;
      await this.port.write(CAM(CAMERA.clock), Uint8Array.from([t & 0xff, (t >>> 8) & 0xff, (t >>> 16) & 0xff, (t >>> 24) & 0xff])).catch(() => undefined);
    }
    // Settings on the control point: read each; one that answers is offered.
    for (const s of CAMERA_SETTINGS) {
      if (s.control == null) continue;
      const r = await this.control(Uint8Array.from([s.control, 0x00]));
      if (r && r[2] === 0x01 && r.length >= 5) { this.controls.add(s.control); this.state = { ...this.state, values: { ...this.state.values, [s.key]: r[4] } }; this.told(); }
    }
    if (this.formats) await this.pushFormats(this.formats);
  }

  private hasSetting(s: CameraSetting): boolean { return s.c ? this.has.has(s.c) : s.control != null && this.controls.has(s.control); }
  /** Whether the unit has a control: 'clip', 'photo', or a setting's key. A control is offered only then. */
  offers(what: string): boolean {
    if (what === 'clip') return this.has.has(CAMERA.clip.c);
    if (what === 'photo') return this.has.has(CAMERA.photo.c);
    const s = CAMERA_SETTINGS.find((x) => x.key === what);
    return !!s && this.hasSetting(s);
  }
  /** The settings the sheet shows: those the unit has, never the ones Cockpit sets itself. */
  shown(): CameraSetting[] { return CAMERA_SETTINGS.filter((s) => !s.pushed && this.hasSetting(s)); }
  /** A setting's choice now, if the unit reported a value that is known. */
  choice(key: string): CameraChoice | undefined {
    const s = CAMERA_SETTINGS.find((x) => x.key === key), v = this.state.values[key];
    return s && v != null ? s.choices.find((c) => c.value === v) : undefined;
  }
  /** A switch's state: true on, false off, undefined not reported. */
  isOn(key: string): boolean | undefined {
    const s = CAMERA_SETTINGS.find((x) => x.key === key), v = this.state.values[key];
    return !s || v == null ? undefined : v === s.on ? true : v === s.off ? false : undefined;
  }
  /** "Recording" in the menu's words: the camera reports it is keeping a clip or recording because of the radar. */
  get recording(): boolean { return !!this.state.clip || !!this.state.radarRecording; }

  /** Bytes on one of the camera's places; true if it was the camera's. */
  take(c: string, b: Uint8Array): boolean {
    const s = cameraChar(c);
    if (!s || !b.length) return !!s;
    if (s === CAMERA.clip.state) this.state = { ...this.state, clip: b[0] === 0x01 };
    else if (s === CAMERA.radarRecording) this.state = { ...this.state, radarRecording: b[0] === 0x01 };
    else if (s === CAMERA.photo.state) this.state = { ...this.state, photo: b[0] === 0x01 };
    else {
      const set = CAMERA_SETTINGS.find((x) => x.c === s);
      if (!set) return true;
      const was = this.state.values[set.key];
      this.state = { ...this.state, values: { ...this.state.values, [set.key]: b[0] } };
      // Entering On radar activity: the camera is told the road's state at once.
      if (set.key === 'mode' && b[0] === RECORDING_MODE.radar && was !== RECORDING_MODE.radar) this.radarSaid = undefined;
    }
    this.log(`camera  ${s} ${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`);
    this.told();
    return true;
  }

  /** Start or stop keeping a clip. */
  clip(on: boolean): Promise<void> { return this.port.write(CAM(CAMERA.clip.c), Uint8Array.from([on ? CAMERA.clip.start : CAMERA.clip.stop])).catch(() => undefined); }
  /** Take a photo. */
  photo(): Promise<void> { return this.port.write(CAM(CAMERA.photo.c), Uint8Array.from([CAMERA.photo.take])).catch(() => undefined); }
  /** Change a setting to one of its known values; anything else is refused here. */
  async set(key: string, value: number): Promise<boolean> {
    const s = CAMERA_SETTINGS.find((x) => x.key === key);
    if (!s || !s.choices.some((c) => c.value === value) || !this.hasSetting(s)) return false;
    if (s.control != null) {
      const r = await this.control(Uint8Array.from([s.control, 0x00, value]));
      if (r && r[2] === 0x01) { this.state = { ...this.state, values: { ...this.state.values, [key]: r.length >= 5 ? r[4] : value } }; this.told(); return true; }
      return false;
    }
    return this.port.write(CAM(s.c!), Uint8Array.from([value])).then(() => true, () => false);
  }

  /**
   * On radar activity (addendum, part 5): with the camera in that mode and a radar connected, tell the camera whether
   * a vehicle is behind, on change only (and at once on entering the mode or connecting). `behind` undefined: no radar
   * is connected, and nothing is sent.
   */
  async radar(behind: boolean | undefined): Promise<void> {
    if (behind === undefined || this.state.values.mode !== RECORDING_MODE.radar) { if (this.state.values.mode !== RECORDING_MODE.radar) this.radarSaid = undefined; return; }
    const say = behind ? 'behind' : 'clear';
    if (this.radarSaid === say) return;
    this.radarSaid = say;
    await this.control(Uint8Array.from(behind ? CAMERA.radar.behind : CAMERA.radar.clear));
  }

  /** Set the speed unit, the 12 or 24 hour clock and the date order on the camera from Cockpit's units and the phone's
   *  region, at connection and whenever they change. A date order the camera does not have leaves its own. */
  async pushFormats(f: PhoneFormats): Promise<void> {
    this.formats = f;
    const want: Array<[string, number | undefined]> = [
      ['speedUnit', f.imperial ? 0x01 : 0x00], ['timeFormat', f.hour12 ? 0x01 : 0x00],
      ['dateFormat', f.dateOrder === 'mdy' ? 0x01 : f.dateOrder === 'dmy' ? 0x02 : f.dateOrder === 'ymd' ? 0x03 : undefined],
    ];
    for (const [key, v] of want) {
      const s = CAMERA_SETTINGS.find((x) => x.key === key)!;
      if (v == null || !s.c || !this.has.has(s.c) || this.state.values[key] === v) continue;
      await this.port.write(CAM(s.c), Uint8Array.from([v])).catch(() => undefined);
    }
  }
}
