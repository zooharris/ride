import type { HealthAllowed, HealthPort, HealthReadReply, HealthStanding, HealthWorkoutDetail } from './health';
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { SavedGarminKey } from './sync/garminPersonal';
import { chooserBus } from './player/ble/chooserBus';
import { fullUuid, installNativeBluetooth, type KeptPacket, type NativeBluetooth } from './player/ble/native';
import { CHAR, SERVICE } from './player/ble/gatt';
import type { StorageService } from './data/folder/store';

/**
 * Antogo as an installed app (23 Nov 2026; iPhone and iPad from 24 Nov). The same pages run in a browser and inside
 * the app; the app's own side offers a few things a web page may not do: asking Garmin with the rider's personal key,
 * and keeping that key in the device's password store. Everything here is absent in a browser, and the pages say so
 * plainly where it matters.
 *
 * On the Mac the app's own side is the desktop shell (desktop/preload.cjs). On iPhone and iPad it is Antogo's own small
 * native plugin inside the iOS shell (ios/App/App/AntogoNative.swift), wrapped below in the same shape, so the pages
 * use one interface for both.
 */
/** How the Mac app's own download of a newer version stands. */
export interface MacUpdate { state: 'idle' | 'starting' | 'downloading' | 'checking' | 'done' | 'failed' | 'installing' | 'restarting'; name?: string; received?: number; total?: number; why?: string; already?: boolean; /** The app can put the newer one in its own place and start it (28 Nov 2026). */ canInstall?: boolean; /** Why it could not, after trying: the disk image is offered instead. */ installWhy?: string }

interface AppSide {
  kind: 'mac' | 'ios';
  garminFetch(url: string, init?: NetInit): Promise<NetReply>;
  keyCan(): Promise<boolean>;
  keyRead(): Promise<SavedGarminKey | null>;
  keySave(key: string, expires?: string): Promise<SavedGarminKey>;
  keyForget(): Promise<boolean>;
  /** True when a key is kept but this copy of the app cannot read it (an older, unsigned copy sealed it). */
  keyUnreadable?(): Promise<boolean>;
  onBluetooth?(fn: (found: FoundDevice[]) => void): void;
  chooseBluetooth?(id: string): Promise<boolean>;
  /** Mac: a newer Antogo downloaded by the app itself (26 Nov 2026): how it stands, start, cancel, open the file, and be told as it goes. */
  updateState?(): Promise<MacUpdate>;
  updateStart?(): Promise<boolean>;
  updateCancel?(): Promise<boolean>;
  updateOpen?(): Promise<boolean>;
  updateInstall?(): Promise<boolean>;
  onUpdate?(fn: (s: MacUpdate) => void): void;
  /** Mac: open the full list of the engine's (Chromium's) licences in the rider's browser. */
  openEngineNotices?(): Promise<boolean>;
  /** iPhone and iPad: hand files to the system's share and save sheet. False when the rider closed it without saving. */
  shareFiles?(files: Array<{ name: string; mime: string; data: Uint8Array }>): Promise<boolean>;
  /** iPhone and iPad: ask one of the services the rider connects (Intervals.icu, Garmin, their AI) through the app's own side. */
  serviceFetch?(url: string, init?: NetInit): Promise<NetReply>;
  /** iPhone and iPad: a ride is on, with what to write to the trainer and when while the app is not in front; null when the ride is over. */
  rideKeep?(plan: RidePlan | null): Promise<void>;
  /** iPhone and iPad: back in front: what the devices sent meanwhile. */
  rideTake?(): Promise<{ held: boolean; packets: KeptPacket[]; wrote: number }>;
  /** iPhone and iPad: how Bluetooth stands for Antogo, found out without asking the rider anything. */
  bluetoothStanding?(): Promise<BluetoothStanding>;
  /** iPhone and iPad: keep the screen on (a ride in progress), or let it dim again. */
  keepAwake?(on: boolean): Promise<void>;
  /** iPhone and iPad: Apple Health (11 Dec 2026), reading and saving, each only once the rider turns it on. */
  health?: HealthPort;
  /**
   * The folder that keeps the rider's devices in step (2 Dec 2026), on the Mac and on iPhone and iPad: chosen in the
   * system's own window, held from then on, and reached only by paths inside it. A fault comes back with its kind.
   */
  folder?(what: 'choose' | 'held', a?: undefined, b?: undefined, slot?: FolderSlot): Promise<FolderReply<HeldFolder | null>>;
  folder?(what: 'forget', a?: undefined, b?: undefined, slot?: FolderSlot): Promise<FolderReply<boolean>>;
  /** The folder held in the 'next' slot becomes the folder in use: the Mac app (15 Dec 2026), the iPhone and iPad app (18 Dec 2026). */
  folder?(what: 'adopt'): Promise<FolderReply<HeldFolder>>;
  folder?(what: 'list', dir: string, b?: undefined, slot?: FolderSlot): Promise<FolderReply<Array<{ name: string; size?: number; modified?: number; cloudOnly?: boolean; dir?: boolean }>>>;
  folder?(what: 'read', path: string, b?: undefined, slot?: FolderSlot): Promise<FolderReply<string | null>>;
  folder?(what: 'write', path: string, text: string, slot?: FolderSlot): Promise<FolderReply<boolean>>;
  folder?(what: 'readBytes', path: string, b?: undefined, slot?: FolderSlot): Promise<FolderReply<Uint8Array | null>>;
  folder?(what: 'writeBytes', path: string, bytes: Uint8Array, slot?: FolderSlot): Promise<FolderReply<boolean>>;
}
/**
 * A folder as the app's own side holds it: its name for the rider, and the storage service it is in (10 Dec 2026),
 * worked out from where the folder is: one of those named, 'none' (a folder the side can tell is in none of them), or
 * 'unknown' (the iPhone and iPad app, where the system does not always say). Absent from a side from before then.
 */
export interface HeldFolder { label: string; service?: StorageService | 'none' | 'unknown' }
const SERVICES: readonly string[] = ['iCloud Drive', 'Dropbox', 'OneDrive', 'Google Drive'];
/** The service a side named, in the one shape the pages use. */
export const serviceOf = (said: unknown, unnamed: 'none' | 'unknown'): HeldFolder['service'] => (typeof said !== 'string' ? undefined : SERVICES.includes(said) ? said as StorageService : unnamed);
/**
 * Which hold: the folder the rider keeps in step through; one newly chosen for that and not yet taken up (the Mac app,
 * 15 Dec 2026; the iPhone and iPad app, 18 Dec 2026); or another being tried by the folder check only.
 */
export type FolderSlot = 'main' | 'next' | 'probe';
/** What the app's own side answers about the folder: the value, or the kind of fault and its words. */
export type FolderReply<T> = { ok: true; value: T } | { ok: false; kind: string; message: string };
interface NetInit { method?: string; headers?: Record<string, string>; body?: Uint8Array }
interface NetReply { status: number; type: string; body: Uint8Array }
/** The trainer's coming targets for a ride in progress: which trainer, each command with its moment, and what a trainer that dropped and returned is told first. Empty writes: only keep what the devices send. */
export interface RidePlan { id?: string; writes: Array<{ at: number; bytes: Uint8Array }>; rejoin: Uint8Array[] }
/** Bluetooth for Antogo on an iPhone or iPad: not asked about yet, refused, allowed and on, or allowed and off. */
export type BluetoothStanding = 'notAsked' | 'denied' | 'on' | 'off' | 'unsupported';
/** A Bluetooth device the app's search has found. */
export interface FoundDevice { id: string; name: string }

// ---- iPhone and iPad: the native plugin, in the app's own shape ----------------------------------------------------

interface NativePlugin extends NativeBluetooth {
  btAllowed(): Promise<{ allowed: 'allowed' | 'denied' | 'restricted' | 'notAsked' }>;
  keepAwake(o: { on: boolean }): Promise<void>;
  fetch(o: { url: string; method: string; headers: Record<string, string>; body?: string }): Promise<{ status: number; type: string; body: string }>;
  keyRead(): Promise<{ saved?: string }>;
  keySave(o: { saved: string }): Promise<void>;
  keyForget(): Promise<void>;
  share(o: { files: Array<{ name: string; data: string }> }): Promise<{ completed: boolean }>;
  /** `service`: the storage service holding the folder, '' where the system does not say (10 Dec 2026); absent before then. */
  folderChoose(o: { slot?: string }): Promise<{ chosen: boolean; label?: string; service?: string }>;
  folderHeld(o: { slot?: string }): Promise<{ held: boolean; label?: string; service?: string }>;
  /** What the device is, as the system says (10 Dec 2026): "iPhone", "iPad", or "Mac" for the iPad app on a Mac. */
  deviceIs?(): Promise<{ kind?: string }>;
  folderForget(o: { slot?: string }): Promise<void>;
  /** The folder held in the 'next' slot becomes the folder in use (18 Dec 2026). Absent from the app's side before then. */
  folderAdopt?(): Promise<{ held: boolean; label?: string; service?: string }>;
  folderList(o: { dir: string; slot?: string }): Promise<{ entries: Array<{ name: string; size?: number; modified?: number; cloudOnly?: boolean; dir?: boolean }> }>;
  folderRead(o: { path: string; slot?: string }): Promise<{ found: boolean; text?: string }>;
  folderWrite(o: { path: string; text: string; slot?: string }): Promise<void>;
  folderReadBytes(o: { path: string; slot?: string }): Promise<{ found: boolean; text?: string }>;
  folderWriteBytes(o: { path: string; text: string; slot?: string }): Promise<void>;
  /** Apple Health (11 Dec 2026): see HealthPort in src/health.ts. A copy of the app's own side without them refuses the call. */
  healthState(): Promise<HealthStanding>;
  healthAllowRead(): Promise<{ asked: boolean; available?: boolean }>;
  healthRead(o: { from: number; to: number }): Promise<HealthReadReply>;
  healthWorkout(o: { uuid: string }): Promise<HealthWorkoutDetail>;
  healthAllowSave(): Promise<{ allowed: HealthAllowed }>;
  healthSave(o: { ride: string }): Promise<{ saved: boolean; already?: boolean; uuid?: string; why?: string }>;
}

const b64 = (bytes: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** What an iPhone or iPad app's own side from before a call says (18 Dec 2026): pages and side ship together, so only in a mismatched build. */
const OLD_SIDE = 'This copy of the app could not switch to the folder you chose. Update the app, and then choose your Antogo folder again.';
let iosSide: AppSide | null | undefined;
/** What the iPhone and iPad app's own side says the device is, once it has answered (10 Dec 2026). */
let iosDevice: 'iPhone' | 'iPad' | 'Mac' | undefined;
function iOS(): AppSide | null {
  if (iosSide !== undefined) return iosSide;
  iosSide = null;
  try {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'ios') return null;
  } catch { return null; }
  const plugin = registerPlugin<NativePlugin>('AntogoNative');
  // What the device is, from the system itself: an iPad's pages are told it is a Mac (10 Dec 2026). A copy of the app
  // from before then has no answer; the page's own signs are used meanwhile and then.
  void plugin.deviceIs?.().then((r) => { if (r?.kind === 'iPhone' || r?.kind === 'iPad' || r?.kind === 'Mac') iosDevice = r.kind; }).catch(() => undefined);
  // The iPhone's Bluetooth, offered to the player in the shape a browser's has (25 Nov 2026).
  installNativeBluetooth(plugin);
  const ask = async (url: string, init?: NetInit): Promise<NetReply> => {
    const r = await plugin.fetch({ url, method: init?.method ?? 'GET', headers: init?.headers ?? {}, ...(init?.body ? { body: b64(init.body) } : {}) });
    return { status: r.status, type: r.type, body: r.body ? unb64(r.body) : new Uint8Array() };
  };
  const read = async (): Promise<SavedGarminKey | null> => {
    const r = await plugin.keyRead();
    try { return r.saved ? (JSON.parse(r.saved) as SavedGarminKey) : null; } catch { return null; }
  };
  iosSide = {
    kind: 'ios',
    garminFetch: ask,
    serviceFetch: ask,
    keyCan: async () => true,
    keyRead: read,
    keySave: async (key, expires) => {
      const saved: SavedGarminKey = { key: key.trim(), savedAt: new Date().toISOString(), ...(expires ? { expires } : {}) };
      await plugin.keySave({ saved: JSON.stringify(saved) });
      return saved;
    },
    keyForget: async () => { await plugin.keyForget(); return true; },
    shareFiles: async (files) => (await plugin.share({ files: files.map((f) => ({ name: f.name, data: b64(f.data) })) })).completed,
    // Antogo's own "Choose a device" list, fed by the app's search.
    onBluetooth: (fn) => chooserBus.watch(fn),
    chooseBluetooth: async (id) => chooserBus.pick(id),
    keepAwake: async (on) => { await plugin.keepAwake({ on }); },
    rideKeep: async (plan) => {
      if (!plan) { await plugin.btKeep({ on: false }); return; }
      await plugin.btKeep({ on: true, id: plan.id, service: fullUuid(SERVICE.ftms), characteristic: fullUuid(CHAR.controlPoint),
        writes: plan.writes.map((w) => ({ at: w.at, data: b64(w.bytes) })), rejoin: plan.rejoin.map((r) => b64(r)) });
    },
    rideTake: async () => { const r = await plugin.btTake(); return { held: r.held, packets: r.packets, wrote: r.wrote.length }; },
    // The folder: the plugin's own calls, answered in the one shape the Mac's side uses.
    folder: (async (what: string, a?: string | Uint8Array, b?: string | Uint8Array, slot?: FolderSlot) => {
      const at = slot ? { slot } : {};
      try {
        if (what === 'choose') { const r = await plugin.folderChoose(at); return { ok: true, value: r.chosen ? iosHeld(r.label, r.service) : null }; }
        if (what === 'held') { const r = await plugin.folderHeld(at); return { ok: true, value: r.held ? iosHeld(r.label, r.service) : null }; }
        if (what === 'forget') { await plugin.folderForget(at); return { ok: true, value: true }; }
        if (what === 'adopt') {
          if (typeof plugin.folderAdopt !== 'function') return { ok: false, kind: 'unreachable', message: OLD_SIDE };
          const r = await plugin.folderAdopt(); return { ok: true, value: iosHeld(r.label, r.service) };
        }
        if (what === 'list') return { ok: true, value: (await plugin.folderList({ dir: (a as string) ?? '', ...at })).entries };
        if (what === 'read') { const r = await plugin.folderRead({ path: (a as string) ?? '', ...at }); return { ok: true, value: r.found ? r.text ?? '' : null }; }
        if (what === 'readBytes') { const r = await plugin.folderReadBytes({ path: (a as string) ?? '', ...at }); return { ok: true, value: r.found ? unb64(r.text ?? '') : null }; }
        if (what === 'writeBytes') { await plugin.folderWriteBytes({ path: (a as string) ?? '', text: b64(b as Uint8Array), ...at }); return { ok: true, value: true }; }
        await plugin.folderWrite({ path: (a as string) ?? '', text: (b as string) ?? '', ...at });
        return { ok: true, value: true };
      } catch (e) {
        const err = e as { code?: string; message?: string };
        if (err.code === 'UNIMPLEMENTED') return { ok: false, kind: 'unreachable', message: OLD_SIDE };
        return { ok: false, kind: err.code ?? 'unreachable', message: err.message ?? 'Your Antogo folder could not be reached.' };
      }
    }) as AppSide['folder'],
    // Apple Health (11 Dec 2026): the plugin's own calls, as they are. Apple's prompts appear only from the two "allow" calls.
    health: {
      healthState: () => plugin.healthState(),
      healthAllowRead: () => plugin.healthAllowRead(),
      healthRead: (o) => plugin.healthRead(o),
      healthWorkout: (o) => plugin.healthWorkout(o),
      healthAllowSave: () => plugin.healthAllowSave(),
      healthSave: (o) => plugin.healthSave(o),
    },
    bluetoothStanding: async () => {
      const { allowed } = await plugin.btAllowed();
      if (allowed === 'notAsked') return 'notAsked';
      if (allowed !== 'allowed') return 'denied';
      const { state } = await plugin.btState();
      return state === 'on' ? 'on' : state === 'unsupported' ? 'unsupported' : state === 'denied' ? 'denied' : 'off';
    },
  };
  return iosSide;
}

/**
 * A folder held by the iPhone and iPad app, in words (10 Dec 2026). Where the system does not say which storage service
 * holds it (another app's storage goes through Apple's Files window without saying whose it is), the name says so,
 * rather than standing bare as if it were the whole story.
 */
export function iosHeld(label: string | undefined, service: string | undefined): HeldFolder {
  const name = label ?? 'Your Antogo folder';
  const s = serviceOf(service, 'unknown');
  if (s === 'unknown') return { label: `${name}, in storage ${thisDevice()} cannot name`, service: s };
  return { label: name, ...(s ? { service: s } : {}) };
}

const side = (): AppSide | undefined => {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { antogoApp?: AppSide }).antogoApp ?? iOS() ?? undefined;
};

/** The app's own way to the folder that keeps devices in step, or undefined in a browser and in a copy of the app from before it. */
export const appFolder = (): AppSide['folder'] | undefined => { const a = side(); return typeof a?.folder === 'function' ? a.folder.bind(a) as AppSide['folder'] : undefined; };

/** True inside an installed app (Mac, iPhone or iPad), false in a browser. */
export const inApp = (): boolean => !!side();

/** Which installed app this is: the Mac's, or the iPhone and iPad one; null in a browser. */
export const appKind = (): 'mac' | 'ios' | null => side()?.kind ?? null;

/**
 * What the installed app runs on (10 Dec 2026): the Mac app on a Mac; the iPhone and iPad app on whichever the system
 * says, or, until it has answered, by the page's own signs: an iPhone's pages say "iPhone", and an iPad's say "Mac"
 * (so that sites give it their full pages), which in this app can only be an iPad. Null in a browser.
 */
export const appDevice = (): 'Mac' | 'iPhone' | 'iPad' | null => {
  const k = appKind();
  if (k === 'mac') return 'Mac';
  if (k !== 'ios') return null;
  return iosDevice ?? (/iPhone/.test(typeof navigator === 'undefined' ? '' : navigator.userAgent) ? 'iPhone' : 'iPad');
};

/** What Antogo runs on, in words for the pages: "this computer" in the Mac app, "this iPhone" or "this iPad" in the iOS app, "this device" in a browser (which may be either). */
export const thisDevice = (): string => (appKind() === 'ios' ? ({ iPad: 'this iPad', Mac: 'this Mac' } as Record<string, string>)[appDevice() ?? ''] ?? 'this iPhone' : appKind() === 'mac' ? 'this computer' : 'this device');

/**
 * The Mac app's own download of a newer version. `can` is false in a browser, on iPhone and iPad, and in a copy of
 * the Mac app from before 26 Nov 2026, which hands the link to the rider's browser as it always did.
 */
const updateWatchers = new Set<(s: MacUpdate) => void>();
let updateNow: MacUpdate = { state: 'idle' };
let updateWired = false;
function wireUpdate(): void {
  const a = side();
  if (updateWired || !a?.onUpdate) return;
  updateWired = true;
  a.onUpdate((s) => { updateNow = s; updateWatchers.forEach((w) => w(s)); });
  void a.updateState?.().then((s) => { if (s && updateNow.state === 'idle') { updateNow = s; updateWatchers.forEach((w) => w(s)); } }).catch(() => undefined);
}
export const appUpdate = {
  can: (): boolean => typeof side()?.updateStart === 'function',
  now: (): MacUpdate => { wireUpdate(); return updateNow; },
  watch: (fn: (s: MacUpdate) => void): (() => void) => { wireUpdate(); updateWatchers.add(fn); return () => { updateWatchers.delete(fn); }; },
  start: async (): Promise<void> => { wireUpdate(); await side()?.updateStart?.(); },
  cancel: async (): Promise<void> => { await side()?.updateCancel?.(); },
  open: async (): Promise<boolean> => (await side()?.updateOpen?.()) ?? false,
  install: async (): Promise<boolean> => (await side()?.updateInstall?.()) ?? false,
};

/** Where the web version is published, and where the newest file of the Mac app is always found. */
export const WEB_ADDRESS = 'https://zooharris.github.io/ride/';
export const MAC_DOWNLOAD = 'https://github.com/zooharris/ride/releases/latest/download/Antogo.dmg';

/** A request's headers and body in the plain form the app's own side takes. FormData is turned into its bytes. */
async function netInit(init?: RequestInit): Promise<NetInit> {
  const headers: Record<string, string> = {};
  new Headers(init?.headers).forEach((v, k) => { headers[k] = v; });
  let body: Uint8Array | undefined;
  if (init?.body != null) {
    const r = new Response(init.body as BodyInit);
    const type = r.headers.get('content-type');
    if (type && !headers['content-type']) headers['content-type'] = type;
    body = new Uint8Array(await r.arrayBuffer());
  }
  return { method: init?.method, headers, ...(body ? { body } : {}) };
}
const asResponse = (r: NetReply): Response => {
  const empty = r.status === 204 || r.status === 304 || r.body.byteLength === 0;
  return new Response(empty ? null : new Blob([r.body as BlobPart]), { status: r.status, headers: r.type ? { 'content-type': r.type } : {} });
};

/** A fetch that asks Garmin through the app's own side, shaped like the browser's so the same code can use either. */
export const garminFetch: typeof fetch = async (input, init) => {
  const s = side();
  if (!s) throw new Error('Not in the app');
  return asResponse(await s.garminFetch(String(input), await netInit(init)));
};

/**
 * The fetch for the services a rider connects (Intervals.icu and their AI provider). In a browser and on the Mac it
 * is the page's own fetch, as before. On iPhone and iPad it goes through the app's own side, which reaches only those
 * services' addresses: an iOS app's pages have an address of their own that these services may not answer.
 */
export const serviceFetch: typeof fetch = async (input, init) => {
  const s = side();
  if (!s?.serviceFetch) return globalThis.fetch(input, init);
  return asResponse(await s.serviceFetch(String(input), await netInit(init)));
};

/** The Garmin key kept by the app's own side, in the device's password store. */
export const appKey = {
  can: (): Promise<boolean> => side()?.keyCan() ?? Promise.resolve(false),
  read: (): Promise<SavedGarminKey | null> => side()?.keyRead() ?? Promise.resolve(null),
  save: (key: string, expires?: string): Promise<SavedGarminKey> => side()!.keySave(key, expires),
  forget: async (): Promise<void> => { await side()?.keyForget(); },
  /** A key is kept, but this copy of the app can't read it: the rider pastes it once more. */
  unreadable: async (): Promise<boolean> => (await side()?.keyUnreadable?.().catch(() => false)) ?? false,
};

/** iPhone and iPad: whether files go to the system's share and save sheet through the app's own side. */
export const appSharesFiles = (): boolean => typeof side()?.shareFiles === 'function';
/** Hand files to the share and save sheet (iPhone and iPad app). False when the rider closed it without saving. */
export const appShareFiles = (files: Array<{ name: string; mime: string; data: Uint8Array }>): Promise<boolean> => side()!.shareFiles!(files);

/**
 * Choosing a Bluetooth device in the installed app (23 Nov 2026). A browser shows its own list; the app's own side
 * hands the devices it finds to the pages instead, again each time it finds more, and waits for one to be picked.
 */
export const appBluetooth = {
  /** Whether this app can show its own list (an older copy of the app's own side cannot). */
  can: (): boolean => typeof side()?.onBluetooth === 'function' && typeof side()?.chooseBluetooth === 'function',
  watch: (fn: (found: FoundDevice[]) => void): void => { side()?.onBluetooth?.(fn); },
  /** The device picked, by id; an empty id stops the search. */
  choose: (id: string): Promise<boolean> => side()?.chooseBluetooth?.(id) ?? Promise.resolve(false),
};

/**
 * iPhone and iPad: a ride that carries on when the app is not in front (26 Nov 2026). iOS stops an app's pages when
 * the app leaves the screen, so the app's own side keeps what the devices send and keeps the trainer to its targets,
 * and the pages take it all back in when the rider returns. Elsewhere the pages keep running, and there is nothing to keep.
 */
export const appRideKeeper = {
  can: (): boolean => !!side()?.rideKeep && !!side()?.rideTake,
  keep: (plan: RidePlan | null): void => { void side()?.rideKeep?.(plan).catch(() => undefined); },
  take: async (): Promise<{ held: boolean; packets: KeptPacket[]; wrote: number } | null> => (await side()?.rideTake?.().catch(() => null)) ?? null,
};

/** iPhone and iPad: how Bluetooth stands for Antogo, without asking the rider; null elsewhere (a browser and the Mac app answer for themselves). */
export const appBluetoothStanding = async (): Promise<BluetoothStanding | null> => (await side()?.bluetoothStanding?.().catch(() => null)) ?? null;

/** iPhone and iPad: Apple Health's port (11 Dec 2026); undefined in a browser and in the Mac app. */
export const appHealth = (): HealthPort | undefined => side()?.health;

/** iPhone and iPad: keep the screen on during a ride, and let it dim again after. Nothing to do elsewhere (the page asks the browser itself). */
export const appKeepAwake = (on: boolean): void => { void side()?.keepAwake?.(on).catch(() => undefined); };

/** The Mac app's engine notices: the full list of Chromium's licences, opened in the rider's browser. */
export const appNotices = {
  canOpenEngine: (): boolean => typeof side()?.openEngineNotices === 'function',
  openEngine: (): Promise<boolean> => side()?.openEngineNotices?.() ?? Promise.resolve(false),
};
