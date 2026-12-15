/**
 * A camera on a Garmin unit (brief of 14 Dec, part 8, with Fable's correction of the same evening from Garmin's manual
 * for the Varia Vue). The camera keeps a loop of video by itself, by its recording mode; what the phone can do is save
 * a video (start saving a clip, stop saving), take a photo, and change the camera's settings.
 *
 * Driven by one table of settings, CAMERA_SETTINGS: each setting's name, its place on the unit, and its choices with
 * their values. Only choices whose values are known are listed; more are added to the table as they are learned,
 * without touching any screen. Nothing here starts or stops anything by itself. There is no camera screen yet: its
 * design is held for Todd.
 */
import type { Port } from './garmin';

export const cameraChar = (c: string): string | undefined => {
  const m = /^abd231([0-9a-f]{2})-81b1-4429-bc15-eb4869827151$/.exec(c.toLowerCase());
  return m ? `31${m[1]}` : undefined;
};
export const CAM = (short: string) => `abd2${short.toLowerCase()}-81b1-4429-bc15-eb4869827151`;

export interface CameraChoice { value: number; name: string }
export interface CameraSetting { key: string; name: string; c: string; choices: CameraChoice[] }

/** The camera's settings whose values are known. Not yet known (to be learned from another capture): video quality
 *  1080p 30 and 1080p 60, the recording mode "On radar activity" (and the message telling the camera the radar sees a
 *  vehicle), stabilize video, record audio, incident recording and data overlays. */
export const CAMERA_SETTINGS: CameraSetting[] = [
  { key: 'quality', name: 'Video quality', c: '3106', choices: [{ value: 0x09, name: '4K 30' }, { value: 0x05, name: '1440p 30' }] },
  { key: 'mode', name: 'Recording mode', c: '3112', choices: [{ value: 0x00, name: 'Off' }, { value: 0x01, name: 'Continuous' }] },
];

export const CAMERA = {
  /** Save a video: write 01 to start saving, 80 to stop; the unit reports 01 saving, 00 not saving. */
  saveVideo: { c: '3103', start: 0x01, stop: 0x80, state: '3111' },
  /** Take a photo: write 01; the unit reports 01 while taking it, then 00. */
  photo: { c: '3102', take: 0x01, state: '3115' },
  /** The unit's clock: the phone writes the time (Garmin's count of seconds, 4 bytes) at connection. */
  clock: '3104',
} as const;

const GARMIN_EPOCH_S = 631065600;

/** A camera's state, as the unit reports it (never what was last tapped). */
export interface CameraState { saving?: boolean; photo?: boolean; values: Record<string, number> }

export class CameraLink {
  state: CameraState = { values: {} };
  /** The places this camera has. */
  private has = new Set<string>();
  constructor(private readonly port: Port, private readonly told: () => void, private readonly log: (l: string) => void) {}

  /** At connection, as Garmin's app does: listen to every place that reports, read each once, and set the clock. */
  async open(has: Set<string>, now: number): Promise<void> {
    for (const c of has) { const s = cameraChar(c); if (s) this.has.add(s); }
    const reports = [CAMERA.saveVideo.state, CAMERA.photo.state, ...CAMERA_SETTINGS.map((s) => s.c)];
    for (const s of reports) if (this.has.has(s)) await this.port.listen(CAM(s)).catch(() => undefined);
    for (const s of reports) if (this.has.has(s)) await this.port.read(CAM(s)).catch(() => undefined);
    if (this.has.has(CAMERA.clock)) {
      const t = Math.floor(now / 1000) - GARMIN_EPOCH_S;
      await this.port.write(CAM(CAMERA.clock), Uint8Array.from([t & 0xff, (t >>> 8) & 0xff, (t >>> 16) & 0xff, (t >>> 24) & 0xff])).catch(() => undefined);
    }
  }

  /** Whether the unit has a control: 'saveVideo', 'photo', or a setting's key. A control is offered only then. */
  offers(what: string): boolean {
    if (what === 'saveVideo') return this.has.has(CAMERA.saveVideo.c);
    if (what === 'photo') return this.has.has(CAMERA.photo.c);
    const s = CAMERA_SETTINGS.find((x) => x.key === what);
    return !!s && this.has.has(s.c);
  }
  /** A setting's choice now, if the unit reported a value that is known. */
  choice(key: string): CameraChoice | undefined {
    const s = CAMERA_SETTINGS.find((x) => x.key === key), v = this.state.values[key];
    return s && v != null ? s.choices.find((c) => c.value === v) : undefined;
  }

  /** Bytes on one of the camera's places; true if it was the camera's. */
  take(c: string, b: Uint8Array): boolean {
    const s = cameraChar(c);
    if (!s || !b.length) return !!s;
    if (s === CAMERA.saveVideo.state) this.state = { ...this.state, saving: b[0] === 0x01 };
    else if (s === CAMERA.photo.state) this.state = { ...this.state, photo: b[0] === 0x01 };
    else { const set = CAMERA_SETTINGS.find((x) => x.c === s); if (!set) return true; this.state = { ...this.state, values: { ...this.state.values, [set.key]: b[0] } }; }
    this.log(`camera  ${s} ${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`);
    this.told();
    return true;
  }

  /** Start or stop saving a video. */
  saveVideo(on: boolean): Promise<void> { return this.port.write(CAM(CAMERA.saveVideo.c), Uint8Array.from([on ? CAMERA.saveVideo.start : CAMERA.saveVideo.stop])).catch(() => undefined); }
  /** Take a photo. */
  photo(): Promise<void> { return this.port.write(CAM(CAMERA.photo.c), Uint8Array.from([CAMERA.photo.take])).catch(() => undefined); }
  /** Change a setting to one of its known choices; anything else is refused here. */
  set(key: string, value: number): Promise<boolean> {
    const s = CAMERA_SETTINGS.find((x) => x.key === key);
    if (!s || !s.choices.some((c) => c.value === value) || !this.has.has(s.c)) return Promise.resolve(false);
    return this.port.write(CAM(s.c), Uint8Array.from([value])).then(() => true, () => false);
  }
}
