/**
 * The rules behind the swipe-down menu's tabs and the one Devices screen (brief of 14 Dec, 10:50 pm, approved by Todd
 * from sheets AB and AC). Plain functions, so the tests can hold them without drawing a screen.
 */
import type { CameraSetting } from '../sources/camera';

export type MenuTab = 'screen' | 'lights' | 'camera';
export type DeviceTab = 'sensors' | 'lights' | 'camera';

export const MENU_TAB_NAMES: Record<MenuTab, string> = { screen: 'Screen', lights: 'Lights', camera: 'Camera' };
export const DEVICE_TAB_NAMES: Record<DeviceTab, string> = { sensors: 'Sensors', lights: 'Lights', camera: 'Camera' };

/** The swipe-down menu opens on Screen, every time. */
export const MENU_OPENS_ON: MenuTab = 'screen';

/** The menu's tabs: a tab only when there is something to control. Lights with at least one light connected, Camera with
 *  a camera connected; with neither there is no tab strip at all (an empty list), and the Screen controls stand alone. */
export function menuTabs(o: { lights: number; camera: boolean }): MenuTab[] {
  if (!o.lights && !o.camera) return [];
  return ['screen', ...(o.lights ? ['lights' as const] : []), ...(o.camera ? ['camera' as const] : [])];
}

/** The Devices screen's tabs: Sensors and Lights always; Camera when a camera is connected or known. */
export function deviceTabs(o: { camera: boolean }): DeviceTab[] {
  return ['sensors', 'lights', ...(o.camera ? ['camera' as const] : [])];
}

/** The tab shown: the one asked for while it is there, otherwise the first. */
export function tabShown<T>(tabs: T[], want: T | undefined, first: T): T {
  return want != null && tabs.includes(want) ? want : tabs.includes(first) ? first : tabs[0] ?? first;
}

/** The four ways into Devices, and the tab each opens on. */
export const DEVICES_WAYS_IN = {
  /** The ride menu's Sensors (swipe up, More). */
  rideSensors: 'sensors',
  /** "Each light" on the swipe-down menu's Lights tab. */
  eachLight: 'lights',
  /** "All camera settings" on the swipe-down menu's Camera tab. */
  cameraSettings: 'camera',
  /** Outside a ride, the main Menu's Sensors and Lights. */
  menuSensors: 'sensors',
  menuLights: 'lights',
} as const satisfies Record<string, DeviceTab>;

/** A radar's reading on its card: "Clear", "1 car", "2 cars". */
export const radarWord = (cars: number): string => (cars <= 0 ? 'Clear' : `${cars} ${cars === 1 ? 'car' : 'cars'}`);
/** A camera's state on its card: "Recording" while the camera reports it is, otherwise "Ready". */
export const cameraWord = (recording: boolean): string => (recording ? 'Recording' : 'Ready');

/** A sensor's title by its kind, where the kind is clear: a device that only measures power (with or without cadence and
 *  speed), only heart rate ("Heart rate", not "Heart strap": some are arm bands, and a watch is one too; Todd, 14 Dec),
 *  only cadence or only speed. Anything else, and two of one kind, go by their names. */
export function kindTitle(kinds: string[]): string | undefined {
  const k = kinds.filter((x) => x !== 'garmin' && x !== 'light');
  if (k.includes('power') && k.every((x) => x === 'power' || x === 'cadence' || x === 'speed')) return 'Power meter';
  if (k.length === 1) return ({ hr: 'Heart rate', cadence: 'Cadence sensor', speed: 'Speed sensor' } as Record<string, string>)[k[0]];
  return undefined;
}
/** Each sensor's title on the Sensors tab: the rider's own name if given; else its kind where the kind is clear and no
 *  other device listed has that kind title; else its name. */
export function sensorTitles(list: Array<{ id: string; title: string; label?: string; kinds: string[] }>): Record<string, string> {
  const byKind = new Map<string, number>();
  for (const d of list) { const t = d.label ? undefined : kindTitle(d.kinds); if (t) byKind.set(t, (byKind.get(t) ?? 0) + 1); }
  const out: Record<string, string> = {};
  for (const d of list) { const t = d.label ? undefined : kindTitle(d.kinds); out[d.id] = d.label || (t && byKind.get(t) === 1 ? t : d.title); }
  return out;
}

/** The Apple Watch's line beneath its title on the Sensors tab (Todd, 14 Dec, 11:40 pm): what it gives, whether it is
 *  the heart rate in use or standing by, and its battery when it is known. */
export const watchLine = (o: { inUse: boolean; battery?: number }): string =>
  ['Heart rate', o.inUse ? 'in use' : 'standing by', ...(o.battery != null ? [`battery ${o.battery}%`] : [])].join(' · ');

/** The chooser on the Sensors tab (Todd, 14 Dec, 11:40 pm): a measure has a chooser only while more than one device that
 *  gives it is connected now. Devices known but not connected are not listed in it and do not count. With no measure
 *  doubled the list is empty, and there is no chooser block and no sentence at all. */
export function chooserGroups<M>(measures: M[], senders: (m: M) => string[], connected: (id: string) => boolean): Array<{ m: M; ids: string[] }> {
  return measures.map((m) => ({ m, ids: [...new Set(senders(m))].filter(connected) })).filter((g) => g.ids.length > 1);
}

/**
 * A device's full name (brief part 4). A unit may announce a name cut short ("RearVue8", for want of room in what it
 * announces); once connected it says its whole name. The name reported is taken when nothing is known yet, or when it is
 * longer and begins with the name known, spaces and marks aside (so it is the same name, whole). Anything else is left alone: an unrelated
 * name is not taken to be better. Nothing here knows any product.
 */
export function fullerName(known: string | undefined, reported: string | undefined): string | undefined {
  const r = (reported ?? '').trim(), k = (known ?? '').trim();
  if (!r || r === k) return undefined;
  if (!k) return r;
  const bare = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  return r.length > k.length && bare(r).length > bare(k).length && bare(r).startsWith(bare(k)) ? r : undefined;
}
/** The better of two names for one device (as announced now, and as remembered): the fuller one, else the remembered. */
export const bestName = (announced: string | undefined, remembered: string | undefined): string => fullerName(remembered, announced) ?? fullerName(announced, remembered) ?? (remembered || announced || '');

/** How the Camera tab lays out what a camera has (sheet AC): a choice among several is a caption over one row of
 *  buttons; switches sit two to a row while they share a heading, and one left over takes the full width. */
export type CameraRow =
  | { kind: 'caption'; text: string }
  | { kind: 'choice'; setting: CameraSetting }
  | { kind: 'switches'; settings: CameraSetting[] };
export function cameraRows(shown: CameraSetting[]): CameraRow[] {
  const out: CameraRow[] = [];
  let group: string | undefined;
  for (const s of shown) {
    if (s.kind === 'choice') { out.push({ kind: 'caption', text: s.short ?? s.name }, { kind: 'choice', setting: s }); group = undefined; continue; }
    if (s.group && s.group !== group) out.push({ kind: 'caption', text: s.group });
    const last = out[out.length - 1];
    if (last?.kind === 'switches' && last.settings.length === 1 && (s.group ?? '') === (last.settings[0].group ?? '')) last.settings.push(s);
    else out.push({ kind: 'switches', settings: [s] });
    group = s.group;
  }
  return out;
}
/** A choice's word on a button. */
export const choiceWord = (c: { name: string; short?: string }): string => c.short ?? c.name;
