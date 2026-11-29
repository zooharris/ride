import { describe, expect, it } from 'vitest';
import { fraction, megabytes, updateWords } from './macUpdateWords';
// The downloader's own pure parts, shared with the Mac app's own side.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { fileOf, baseName, freeName, why } = require('../../desktop/update.cjs') as { fileOf: (r: unknown) => { url: string; size: number; sha256?: string; number?: string } | null; baseName: (n?: string) => string; freeName: (b: string, e: (n: string) => boolean) => string; why: (e: unknown) => string };

describe("the Mac app's own download: what the banner says", () => {
  it('counts megabytes as the Finder does', () => { expect(megabytes(231_275_913)).toBe(231); });
  it('says how far it has got', () => {
    expect(updateWords({ state: 'downloading', received: 97_000_000, total: 231_275_913 }, 'Antogo')).toEqual({ head: 'Downloading the newer Antogo…', text: '97 of 231 MB' });
    expect(updateWords({ state: 'downloading', received: 5_000_000 }, 'Antogo').text).toBe('5 MB so far');
    expect(fraction({ state: 'downloading', received: 50, total: 200 })).toBe(0.25);
    expect(fraction({ state: 'downloading', received: 50 })).toBeUndefined();
  });
  it('names the file when it is downloaded, and says so when it already was', () => {
    expect(updateWords({ state: 'done', name: 'Antogo 316.dmg' }, 'Antogo').text).toContain('Antogo 316.dmg');
    expect(updateWords({ state: 'done', name: 'Antogo 316.dmg', already: true }, 'Antogo').head).toContain('already');
  });
  it('gives the reason a download did not finish', () => { expect(updateWords({ state: 'failed', why: 'it stopped before the end' }, 'Antogo').text).toBe('it stopped before the end.'); });
});

describe("the Mac app's own download: the file", () => {
  const release = { tag_name: 'mac-316', assets: [{ name: 'Antogo.dmg', size: 231275913, digest: `sha256:${'a'.repeat(64)}`, browser_download_url: 'https://github.com/zooharris/ride/releases/download/mac-316/Antogo.dmg' }] };
  it('reads where the file is, its size, its fingerprint and the release number', () => {
    expect(fileOf(release)).toEqual({ url: release.assets[0].browser_download_url, size: 231275913, sha256: 'a'.repeat(64), number: '316' });
    expect(fileOf({ tag_name: 'mac-1', assets: [] })).toBeNull();
    expect(fileOf(null)).toBeNull();
  });
  it('is named after its release', () => { expect(baseName('316')).toBe('Antogo 316.dmg'); expect(baseName(undefined)).toBe('Antogo.dmg'); });
  it('never takes the name of a file that is already there', () => {
    const there = new Set(['Antogo.dmg', 'Antogo (2).dmg']);
    expect(freeName('Antogo.dmg', (n) => there.has(n))).toBe('Antogo (3).dmg');
    expect(freeName('Antogo 316.dmg', (n) => there.has(n))).toBe('Antogo 316.dmg');
  });
  it('says why in plain words', () => {
    expect(why(new Error('net::ERR_INTERNET_DISCONNECTED'))).toBe('the internet could not be reached');
    expect(why(new Error('ENOSPC: no space left'))).toBe('there is not enough room on the disk');
  });
});

// The Mac app replacing itself (28 Nov 2026).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const inst = require('../../desktop/install.cjs') as {
  teamOf: (t: string) => string | undefined; bundleOf: (e: string) => string | undefined;
  cannot: (o: { platform: string; bundle?: string; writable: (d: string) => boolean }) => string | undefined;
  swapScript: (o: { pid: number; bundle: string; staged: string; old: string }) => string;
  createInstaller: (o: Record<string, unknown>) => { can(): boolean; why(): string | undefined; install(dmg: string): Promise<boolean> };
};

describe('the Mac app replacing itself', () => {
  const exe = '/Applications/Antogo.app/Contents/MacOS/Antogo';
  const signed = (team: string) => `Identifier=cc.antogo\nTeamIdentifier=${team}\n`;
  function setUp(o: { team?: string; newTeam?: string; verify?: number; writable?: boolean; appInside?: boolean } = {}) {
    const ran: string[] = [];
    const launched: string[] = [];
    const written: Record<string, string> = {};
    const removed: string[] = [];
    const fs = {
      constants: { W_OK: 2 },
      accessSync: () => { if (o.writable === false) throw new Error('EACCES'); },
      mkdirSync: () => undefined,
      existsSync: (p: string) => (p.endsWith('/image/Antogo.app') ? o.appInside !== false : true),
      rmSync: (p: string) => { removed.push(p); },
      writeFileSync: (p: string, text: string) => { written[p] = text; },
    };
    const run = async (cmd: string, args: string[]) => {
      ran.push(`${cmd.split('/').pop()} ${args.join(' ')}`);
      if (cmd.endsWith('codesign') && args[0] === '--verify') return { code: o.verify ?? 0, out: '' };
      if (cmd.endsWith('codesign')) return { code: 0, out: signed(args[2].startsWith('/Applications') ? (o.team ?? 'TEAM1') : (o.newTeam ?? o.team ?? 'TEAM1')) };
      return { code: 0, out: '' };
    };
    const i = inst.createInstaller({ run, fs, exe, pid: 4242, platform: 'darwin', tmp: () => '/tmp/u', launch: (s: string) => { launched.push(s); } });
    return { i, ran, launched, written, removed };
  }

  it('reads the developer and finds its own bundle', () => {
    expect(inst.teamOf(signed('ABCDE12345'))).toBe('ABCDE12345');
    expect(inst.teamOf('TeamIdentifier=not set')).toBeUndefined();
    expect(inst.bundleOf(exe)).toBe('/Applications/Antogo.app');
    expect(inst.bundleOf('/usr/bin/electron')).toBeUndefined();
  });
  it('does not try from the disk image, from a place it cannot change, or off a Mac', () => {
    const writable = () => true;
    expect(inst.cannot({ platform: 'darwin', bundle: '/Applications/Antogo.app', writable })).toBeUndefined();
    expect(inst.cannot({ platform: 'darwin', bundle: '/Volumes/Antogo/Antogo.app', writable })).toMatch(/disk image/);
    expect(inst.cannot({ platform: 'darwin', bundle: '/private/var/folders/x/AppTranslocation/y/d/Antogo.app', writable })).toMatch(/Applications/);
    expect(inst.cannot({ platform: 'darwin', bundle: '/Applications/Antogo.app', writable: () => false })).toMatch(/cannot be changed/);
    expect(inst.cannot({ platform: 'win32', bundle: '/Applications/Antogo.app', writable })).toMatch(/not a Mac/);
  });
  it('opens the image, checks the signature and the developer, copies, closes the image, and hands over to the helper', async () => {
    const s = setUp();
    expect(await s.i.install('/Users/a/Downloads/Antogo 341.dmg')).toBe(true);
    expect(s.ran.map((r) => r.split(' ').slice(0, 2).join(' '))).toEqual(['hdiutil attach', 'codesign --verify', 'codesign -dv', 'codesign -dv', 'ditto /tmp/u/image/Antogo.app', 'codesign --verify', 'hdiutil detach']);
    expect(s.launched).toEqual(['/tmp/u/swap.sh']);
    const script = s.written['/tmp/u/swap.sh'];
    expect(script).toContain('kill -0 4242');
    expect(script).toContain("mv '/Applications/.Antogo-newer-4242.app' '/Applications/Antogo.app'");
    expect(script.trim().split('\n').pop()).toBe("open '/Applications/Antogo.app'");
  });
  it('changes nothing when the newer app is from another developer, or fails its check', async () => {
    const other = setUp({ newTeam: 'SOMEONE' });
    await expect(other.i.install('/d/Antogo.dmg')).rejects.toThrow(/same developer/);
    expect(other.launched).toEqual([]);
    expect(other.ran.some((r) => r.startsWith('ditto'))).toBe(false);
    expect(other.ran[other.ran.length - 1]).toMatch(/^hdiutil detach/);
    const broken = setUp({ verify: 1 });
    await expect(broken.i.install('/d/Antogo.dmg')).rejects.toThrow(/signature check/);
    expect(broken.launched).toEqual([]);
    const unsigned = setUp({ team: 'not set' });
    await expect(unsigned.i.install('/d/Antogo.dmg')).rejects.toThrow(/same developer/);
  });
  it('quotes a path with an apostrophe safely in the helper', () => {
    expect(inst.swapScript({ pid: 1, bundle: "/Users/o'neil/Antogo.app", staged: '/s.app', old: '/o.app' })).toContain(`'/Users/o'\\''neil/Antogo.app'`);
  });
  it('says Restart to update when the app can, and falls back to the disk image with the reason when it could not', () => {
    expect(updateWords({ state: 'done', name: 'Antogo 341.dmg', canInstall: true }, 'Antogo').text).toMatch(/Press Restart to update/);
    const w = updateWords({ state: 'done', name: 'Antogo 341.dmg', installWhy: 'the downloaded app failed its signature check' }, 'Antogo');
    expect(w.head).toBe('Antogo could not update itself:');
    expect(w.text).toMatch(/Nothing was changed.*Quit and open the installer/);
    expect(updateWords({ state: 'restarting' }, 'Antogo').head).toBe('Antogo is restarting…');
  });
});
