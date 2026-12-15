/** The iPhone app's own side (ios/App/App/SceneDelegate.swift), as the pages see it. In a browser there is none. */
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { HealthPort } from '../health';
import type { WatchPort } from '../watch/link';

export type NativeEvent =
  | { t: number; k: 'ble'; id: string; c: string; d: string; s?: string }
  | { t: number; k: 'kinds'; id: string; kinds: string[] }
  /** Everything a held device offers has been found; c lists the places it has. */
  | { t: number; k: 'ready'; id: string; c: string[] }
  | { t: number; k: 'gatt'; id: string; s: string; c: string; p: string }
  | { t: number; k: 'link'; id: string; on: boolean; name?: string }
  /** The name a connected device reports for itself (its whole name, where what it announced was cut short). */
  | { t: number; k: 'name'; id: string; name: string }
  /** A device refused a step (an ATT error), or the link failed with an error (14 Dec). */
  | { t: number; k: 'fault'; id: string; c?: string; op: 'listen' | 'write' | 'read' | 'link'; code: number; domain: string }
  | { t: number; k: 'loc'; lat: number; lon: number; acc: number; alt?: number; vacc?: number; spd?: number; crs?: number }
  | { t: number; k: 'baro'; rel: number }
  /** A button pressed on the Apple Watch (RideWatch.swift), kept in order with everything else. */
  | { t: number; k: 'watch'; c: import('../watch/link').WatchCommand; id: string };

export interface FoundSensor { id: string; name: string; kinds: string[] }

export interface RideNative {
  btState(): Promise<{ state: 'on' | 'off' | 'denied' | 'unsupported' | 'unknown' }>;
  btScan(o?: { all?: boolean }): Promise<void>;
  btStopScan(): Promise<void>;
  btUse(o: { id: string }): Promise<{ state: string; known?: boolean }>;
  btDrop(o: { id: string }): Promise<void>;
  btWrite(o: { id: string; service: string; characteristic: string; data: string; noReply?: boolean; readBack?: boolean }): Promise<void>;
  btNotify(o: { id: string; service: string; characteristic: string; on?: boolean }): Promise<void>;
  btRead(o: { id: string; service: string; characteristic: string }): Promise<void>;
  folderChoose(): Promise<{ chosen: boolean; label?: string }>;
  folderHeld(): Promise<{ held: boolean; label?: string }>;
  folderForget(): Promise<void>;
  folderList(o: { dir: string }): Promise<{ entries: Array<{ name: string; size?: number; modified?: number; cloudOnly?: boolean; dir?: boolean }> }>;
  folderRead(o: { path: string }): Promise<{ found: boolean; text?: string }>;
  folderWrite(o: { path: string; text: string }): Promise<void>;
  /** A file's bytes as base64 (a ride's file), and writing one from base64. */
  folderReadBytes(o: { path: string }): Promise<{ found: boolean; text?: string }>;
  folderWriteBytes(o: { path: string; text: string }): Promise<void>;
  btInspect(o: { id: string; on: boolean; keep?: boolean }): Promise<void>;
  locStart(): Promise<{ allowed: 'allowed' | 'denied' | 'restricted' | 'notAsked' }>;
  locStop(): Promise<void>;
  riding(o: { on: boolean; awake?: boolean }): Promise<void>;
  drain(): Promise<{ events: NativeEvent[]; now: number }>;
  share(o: { files: Array<{ name: string; data: string }> }): Promise<{ completed: boolean }>;
  screen(o: { brightness?: number; holdEdges?: boolean }): Promise<{ brightness: number }>;
  /** Files another app handed to Antogo Cockpit ("Open in Antogo Cockpit"), each once: name and bytes as base64. */
  openedFiles(): Promise<{ files: Array<{ name: string; data: string }> }>;
  /** Apple's weather service where the rider is (see src/weather.ts for the shape). */
  weather(o: { lat: number; lon: number; brief?: boolean }): Promise<unknown>;
  /** Apple Music: what is playing, the controls, the volume, playlists. */
  musicState(): Promise<MusicState>;
  musicAllow(): Promise<{ allowed: string }>;
  musicDo(o: { do: string }): Promise<void>;
  musicVolume(o: { v: number }): Promise<void>;
  musicPlaylists(): Promise<{ allowed: string; lists: Array<{ id: string; name: string; count: number }> }>;
  musicPlay(o: { id: string; shuffle?: boolean }): Promise<void>;
  /** Apple Health (9 Dec): see src/health.ts. Write only; nothing is read. */
  healthState: HealthPort['healthState'];
  healthAllow: HealthPort['healthAllow'];
  healthSave: HealthPort['healthSave'];
  /** The Apple Watch app (10 Dec): see src/watch/link.ts. */
  watchTake: WatchPort['watchTake'];
  watchSend: WatchPort['watchSend'];
  watchOpen: WatchPort['watchOpen'];
  watchData: WatchPort['watchData'];
  /** Voice and tones from the app's own side (10 Dec), heard with the phone locked: src/sound.ts. */
  soundSay(o: { words: string }): Promise<void>;
  /** The picture of the watch (item 6 of 10 Dec): a page drawn by the watch app's own views, as PNG (base64), and the
   *  tap map, each field painted in its own flat color. */
  watchPicture(o: { frame: string; page: string; selected?: number; width: number; height: number; scale: number; route: number[][]; trail: number[][]; roads: number[][][]; kinds?: number[] }): Promise<{ png: string; hits: string }>;
  soundNotes(o: { notes: Array<{ hz: number; at: number; len: number; loud: number }> }): Promise<void>;
  device(): Promise<{ battery: number; charging: boolean; /** Test build on the publishing machine only. */ tour?: boolean }>;
  addListener(event: 'btFound', fn: (e: { devices: FoundSensor[] }) => void): unknown;
}

export const isNative = Capacitor.isNativePlatform();
export const native: RideNative | undefined = isNative ? registerPlugin<RideNative>('RideNative') : undefined;

export const toBase64 = (bytes: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
export const fromBase64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export interface MusicState { allowed: string; playing: boolean; volume: number; title?: string; artist?: string; album?: string; id?: string; duration?: number; position?: number; art?: string; fromCockpit?: boolean; next?: Array<{ title: string; artist: string }> }
