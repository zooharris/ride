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
export const radarWord = (cars: number | undefined): string => (cars == null ? '–' : cars <= 0 ? 'Clear' : `${cars} ${cars === 1 ? 'car' : 'cars'}`);
/** A camera's state on its card: "Recording" while the camera reports it is, otherwise "Ready". */
export const cameraWord = (recording: boolean): string => (recording ? 'Recording' : 'Ready');

/**
 * A device on the Sensors tab (Todd, 15 Dec, 12:05 am): "You don't know in advance what sensors a rider will connect, and
 * you must determine what kind of sensor each is after it's connected." So Cockpit makes up no title from a kind. A card
 * is titled with the device's own name: the name the rider gave it, if any, else the full name the device reports. The
 * line beneath lists what the device has been found to give since it connected, from what it offers and sends, never
 * from its product or type; then its battery, when it reports one.
 */
export const UNNAMED = 'Unnamed device';
export const deviceTitle = (o: { label?: string; reported?: string }): string => (o.label ?? '').trim() || (o.reported ?? '').trim() || UNNAMED;

/** What a device gives, in the words on its card; in the order Cockpit lists them. A light is on the Lights tab, and a
 *  Garmin unit's own channel is no measure, so neither is listed here. */
export const GIVES_WORDS: Record<string, string> = { power: 'Power', hr: 'Heart rate', cadence: 'Cadence', speed: 'Speed', radar: 'Radar', di2: 'Di2 buttons (trial)', camera: 'Camera' };
/** What a device not yet connected announces it offers, in Add a device and the first-run search: the services in its
 *  announcement. The standard speed-and-cadence service may carry either or both, so it is not taken to be speed. */
export const ADVERT_WORDS: Record<string, string> = { power: 'Power', hr: 'Heart rate', speed: 'Speed or cadence', radar: 'Radar', light: 'Light', di2: 'Di2 buttons (trial)', camera: 'Camera' };
const GIVES_ORDER = Object.keys(GIVES_WORDS);
export const givesShown = (found: string[]): string[] => GIVES_ORDER.filter((k) => found.includes(k));

/**
 * The line beneath a device's name: each thing it has been found to give, then its battery. A measure that two or more
 * connected devices give now carries "in use" or "standing by" (`state`); a device that is the only one giving its
 * measure says neither, because nothing is waiting and nothing is missing. Empty when nothing is found yet and no
 * battery is reported: then there is no line at all.
 */
export function cardLine(o: { found: string[]; battery?: number; place?: 'front' | 'rear'; state?: (m: string) => 'in use' | 'standing by' | undefined }): string {
  const gives = givesShown(o.found).map((k) => { const st = o.state?.(k); return st ? `${GIVES_WORDS[k]} ${st}` : GIVES_WORDS[k]; });
  return [...gives, ...(o.place ? [`marked ${o.place === 'front' ? 'Front' : 'Rear'}`] : []), ...(o.battery != null ? [`battery ${o.battery}%`] : [])].join(' · ');
}
/** A measure's state on a card: only where two or more connected devices give it (the chooser's own condition). */
export function stateOf(m: string, id: string, givers: string[], inUse: string | undefined): 'in use' | 'standing by' | undefined {
  if (new Set(givers).size < 2 || !givers.includes(id)) return undefined;
  return inUse === id ? 'in use' : 'standing by';
}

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
