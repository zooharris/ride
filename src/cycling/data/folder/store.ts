/**
 * A folder the rider chose in cloud storage they already have (2 Dec 2026), as the app sees it: a place to list, read
 * and write small text files. Each kind of device reaches its folder its own way (a browser's hold on a folder, the
 * Mac app's own side, the iPhone and iPad app's own side); the rest of the app uses only this.
 *
 * Paths are relative to the chosen folder, with forward slashes: "devices/Mac-ab12.json".
 */
export interface FolderEntry { name: string; size?: number; modified?: number; /** Listed, but the storage service has not put its contents on this device. */ cloudOnly?: boolean; dir?: boolean }

/** What can go wrong with a folder, in kinds the app has words for. */
export type FaultKind =
  | 'unreachable'    // the folder cannot be found or opened (moved, renamed, the storage app signed out)
  | 'permission'     // this device must be allowed again (a browser asks at each start)
  | 'arriving'       // a file is listed but its contents are not here yet
  | 'unreadable'     // a file is here but is not whole, or not Antogo's
  | 'unwritable';    // the folder is there but cannot be written to
export class FolderFault extends Error {
  constructor(public kind: FaultKind, message: string, public file?: string) { super(message); }
}

export interface FolderStore {
  /** The folder's name as the rider knows it ("Antogo", in iCloud Drive). */
  label(): Promise<string>;
  /** The files and folders directly inside `dir` ('' for the chosen folder itself). Empty when `dir` does not exist. */
  list(dir: string): Promise<FolderEntry[]>;
  /** A file's text, or null when there is no such file. Throws a FolderFault when it is listed but not here yet. */
  read(path: string): Promise<string | null>;
  /** Write a whole file, making its folder if need be. */
  write(path: string, text: string): Promise<void>;
  /** A file's bytes (a ride's original file), or null when there is no such file. */
  readBytes(path: string): Promise<Uint8Array | null>;
  /** Write a whole file from bytes, making its folder if need be. */
  writeBytes(path: string, bytes: Uint8Array): Promise<void>;
  /** Let go of the folder and take hold of it again from what was kept, as a fresh start of the app would. */
  reopen?(): Promise<void>;
  /**
   * The storage service the folder is in, where this device can tell (10 Dec 2026): from where the folder is on a Mac,
   * from what the system says on an iPhone or iPad ('unknown' where it does not say), 'none' for a folder in none of
   * them. Undefined where nothing can be learned (a browser is never told where a folder is).
   */
  service?: StorageService | 'none' | 'unknown';
}
export type StorageService = 'iCloud Drive' | 'Dropbox' | 'OneDrive' | 'Google Drive';
/**
 * The services whose iPhone and iPad apps do not let another app choose one of their folders (tested 9 Dec 2026: the
 * Files window grays them out), so only a Mac can keep in step through a folder there.
 */
export const MAC_ONLY: readonly StorageService[] = ['OneDrive', 'Google Drive'];
export const macOnly = (s: FolderStore | null | undefined): StorageService | undefined => (s?.service && (MAC_ONLY as readonly string[]).includes(s.service) ? s.service as StorageService : undefined);

/** A folder held in memory: for the tests, and for the app's own checks of its rules. Faults can be set per file. */
export class MemoryFolder implements FolderStore {
  files = new Map<string, string>();
  /** Files whose contents have not arrived, files cut short, and whether the folder can be reached or written at all. */
  arriving = new Set<string>();
  gone = false;
  readOnly = false;
  writes: string[] = [];
  constructor(private name = 'Antogo') {}
  async label() { return this.name; }
  private check() { if (this.gone) throw new FolderFault('unreachable', 'The folder cannot be reached.'); }
  async list(dir: string): Promise<FolderEntry[]> {
    this.check();
    const pre = dir ? `${dir.replace(/\/$/, '')}/` : '';
    const seen = new Map<string, FolderEntry>();
    for (const [path, size] of [...[...this.files].map(([k, v]) => [k, v.length] as [string, number]), ...[...this.bytes].map(([k, v]) => [k, v.byteLength] as [string, number])]) {
      if (!path.startsWith(pre)) continue;
      const rest = path.slice(pre.length), cut = rest.indexOf('/');
      if (cut >= 0) seen.set(rest.slice(0, cut), { name: rest.slice(0, cut), dir: true });
      else seen.set(rest, { name: rest, size, cloudOnly: this.arriving.has(path) });
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
  async read(path: string): Promise<string | null> {
    this.check();
    if (this.arriving.has(path)) throw new FolderFault('arriving', 'This file has not arrived on this device yet.', path);
    return this.files.get(path) ?? null;
  }
  async write(path: string, text: string): Promise<void> {
    this.check();
    if (this.readOnly) throw new FolderFault('unwritable', 'The folder cannot be written to.', path);
    this.files.set(path, text);
    this.writes.push(path);
  }
  bytes = new Map<string, Uint8Array>();
  async readBytes(path: string): Promise<Uint8Array | null> {
    this.check();
    if (this.arriving.has(path)) throw new FolderFault('arriving', 'This file has not arrived on this device yet.', path);
    return this.bytes.get(path) ?? null;
  }
  async writeBytes(path: string, bytes: Uint8Array): Promise<void> {
    this.check();
    if (this.readOnly) throw new FolderFault('unwritable', 'The folder cannot be written to.', path);
    this.bytes.set(path, bytes);
    this.writes.push(path);
  }
  async reopen() { this.check(); }
}
