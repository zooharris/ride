import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { macOnlyWords, pickFolderWords, setupFolderWords, storagePlace } from './storageWords';
import { macOnly, type FolderStore } from '../data/folder/store';
import { iosHeld, serviceOf } from '../shell';

/**
 * Which storage works where (10 Dec 2026), as tested with "Check another folder": iCloud Drive and Dropbox on a Mac,
 * an iPhone and an iPad; OneDrive and Google Drive on a Mac only. Only what was tested is said.
 */
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
afterEach(() => { vi.unstubAllGlobals(); });

describe('the words, by where they are read', () => {
  it('where: the iPhone and iPad app; a Mac, in the app or a browser; anywhere else', () => {
    expect(storagePlace('ios', MAC, 5)).toBe('ios');
    expect(storagePlace('mac', MAC, 0)).toBe('mac');
    expect(storagePlace(null, MAC, 0)).toBe('mac');
    expect(storagePlace(null, MAC, 5)).toBe('other');        // an iPad's browser says it is a Mac
    expect(storagePlace(null, WIN, 0)).toBe('other');
  });

  it('the iPhone and iPad app names the two that work there, and says why the other two do not', () => {
    for (const w of [pickFolderWords('ios'), setupFolderWords('ios')]) {
      expect(w).toContain('iCloud Drive or Dropbox');
      expect(w).toContain('A folder in OneDrive or Google Drive cannot be chosen on an iPhone or iPad, because those apps do not let other apps choose a folder.');
      expect(w).not.toMatch(/\(iCloud Drive, Dropbox, OneDrive/);
    }
  });

  it('a Mac names all four, and what OneDrive and Google Drive mean for an iPhone or iPad', () => {
    for (const w of [pickFolderWords('mac'), setupFolderWords('mac')]) {
      expect(w).toContain('iCloud Drive, Dropbox, OneDrive or Google Drive');
      expect(w).toContain('A folder in OneDrive or Google Drive cannot be chosen on an iPhone or iPad');
      expect(w).toContain('To keep an iPhone or iPad in step, use iCloud Drive or Dropbox.');
    }
  });

  it('anywhere else, the whole of what was tested, and nothing about any other service', () => {
    for (const w of [pickFolderWords('other'), setupFolderWords('other')]) {
      expect(w).toContain('iCloud Drive and Dropbox work on a Mac, an iPhone and an iPad');
      expect(w).toContain('A folder in OneDrive or Google Drive cannot be chosen on an iPhone or iPad');
    }
    for (const place of ['ios', 'mac', 'other'] as const) expect(pickFolderWords(place)).not.toMatch(/Box\b|pCloud|Nextcloud|Sync\.com/);
  });

  it('on a Mac, a folder in OneDrive or Google Drive is said to be for a Mac only; others are not', () => {
    const store = (service: FolderStore['service']) => ({ service }) as FolderStore;
    expect(macOnly(store('OneDrive'))).toBe('OneDrive');
    expect(macOnly(store('Google Drive'))).toBe('Google Drive');
    for (const s of ['iCloud Drive', 'Dropbox', 'none', 'unknown', undefined] as const) expect(macOnly(store(s))).toBeUndefined();
    expect(macOnly(null)).toBeUndefined();
    expect(macOnlyWords('OneDrive')).toBe('The folder you chose is in OneDrive. A folder in OneDrive cannot be chosen on an iPhone or iPad, because that app does not let other apps choose a folder. To keep an iPhone or iPad in step too, choose a folder in iCloud Drive or Dropbox.');
  });
});

describe('the service a folder is in', () => {
  const { serviceOf: onMac, createFolder } = createRequire(import.meta.url)('../../desktop/folder.cjs') as { serviceOf: (p: string) => string; createFolder: (o: object) => { choose(): Promise<{ label: string; service: string } | null>; held(): { label: string; service: string } | null } };

  it('on a Mac, from where the folder is, never from its own name', () => {
    expect(onMac('/Users/r/Library/Mobile Documents/com~apple~CloudDocs/Antogo')).toBe('iCloud Drive');
    expect(onMac('/Users/r/Library/CloudStorage/Dropbox/Antogo')).toBe('Dropbox');
    expect(onMac('/Users/r/Library/CloudStorage/OneDrive-Personal/Antogo')).toBe('OneDrive');
    expect(onMac('/Users/r/Library/CloudStorage/OneDrive-SharedLibraries-Acme/Antogo')).toBe('OneDrive');
    expect(onMac('/Users/r/Library/CloudStorage/GoogleDrive-r@example.com/My Drive/Antogo')).toBe('Google Drive');
    // Where each kept its folders before the Mac's own place for them.
    expect(onMac('/Users/r/Dropbox/Antogo')).toBe('Dropbox');
    expect(onMac('/Users/r/Dropbox (Team)/Antogo')).toBe('Dropbox');
    expect(onMac('/Users/r/OneDrive - Acme/Antogo')).toBe('OneDrive');
    expect(onMac('/Users/r/Google Drive/Antogo')).toBe('Google Drive');
    expect(onMac('/Volumes/GoogleDrive/My Drive/Antogo')).toBe('Google Drive');
    // A folder merely named after a service is in none of them.
    expect(onMac('/Users/r/Documents/OneDrive backup')).toBe('none');
    expect(onMac('/Users/r/Desktop/Google Drive')).toBe('none');
    expect(onMac('/Users/r/Library/CloudStorage/Box-Box/Antogo')).toBe('none');
  });

  it('the Mac app tells the pages the folder\'s name with its service, and the service on its own', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'antogo-svc-'));
    const picked = join(dir, 'Library', 'CloudStorage', 'OneDrive-Personal', 'Antogo');
    mkdirSync(picked, { recursive: true });
    const keptFile = join(dir, 'kept.json');
    writeFileSync(keptFile, '{}');
    const f = createFolder({ fs: await import('node:fs'), keptFile, choose: async () => picked, download: () => undefined });
    expect(await f.choose()).toEqual({ label: 'Antogo, in OneDrive', service: 'OneDrive' });
    expect(f.held()).toEqual({ label: 'Antogo, in OneDrive', service: 'OneDrive' });
  });

  it('on an iPhone or iPad, where the system does not say, the name says so', () => {
    vi.stubGlobal('window', { antogoApp: { kind: 'ios' } });
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', maxTouchPoints: 5 });
    expect(iosHeld('Antogo', '')).toEqual({ label: 'Antogo, in storage this iPhone cannot name', service: 'unknown' });
    expect(iosHeld('Antogo, in iCloud Drive', 'iCloud Drive')).toEqual({ label: 'Antogo, in iCloud Drive', service: 'iCloud Drive' });
    // A copy of the app's own side from before this says nothing of the service: the name stands as it did.
    expect(iosHeld('Antogo', undefined)).toEqual({ label: 'Antogo' });
    expect(serviceOf('Box', 'unknown')).toBe('unknown');
    expect(serviceOf(undefined, 'none')).toBeUndefined();
  });
});
