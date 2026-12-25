/**
 * The corrections after build 61 (10 Dec): the simulated ride (item 1), sound with the phone locked (item 2), the
 * workout page with a route (item 3), the watch's look (items 4 and 5), the phone's picture of the watch (item 6), the
 * crown in the field list (item 7) and the tile's mark (item 8).
 */
import { describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { PracticeRide } from './sources/sim';
import { THRESHOLDS } from './engine/thresholds';
import { Sound, type SoundPort } from './sound';
import { TURN_BAND_M, turnSignDue } from './engine/turnSign';
import { WATCH_LOOK_CHOICES, watchLookFor } from './watch/look';
import { HIT_COLORS, placeCard, placeOfPixel, previewFrame, previewPages } from './watch/preview';
import { WATCH_KINDS, startingWatchPages, watchFieldValues } from './watch/pages';
import { WATCH } from './watch/frame';
import { loadSettings, type Theme } from './settings';
import { SIMULATED_RIDE } from './hub';
import { WatchLink, type RideControls } from './watch/link';

const swift = (f: string) => readFileSync(new URL(`../ios/App/${f}`, import.meta.url), 'utf8');

describe('item 1: the simulated ride', () => {
  const ride = (paused: (t: number) => boolean) => {
    const sim = new PracticeRide(250);
    const out = [];
    for (let t = 1000; t <= 240_000; t += 1000) out.push(sim.step(t, paused(t)));
    return out;
  };

  it('is called a simulated ride wherever a rider reads it', () => {
    expect(SIMULATED_RIDE).toBe('Simulated ride');
    const ui = ['src/ui/screens.tsx', 'src/ui/Ride.tsx', 'src/ui/Summary.tsx', 'src/ui/Devices.tsx'].map((f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')).join('\n');
    expect(ui).toMatch(/Simulated ride/);
    // Text a rider reads (inside quotes) never says "practice ride" any more.
    expect(ui.match(/['"`][^'"`\n]*[Pp]ractice ride[^'"`\n]*['"`]/g) ?? []).toEqual([]);
    const watch = swift('Watch/Pages.swift') + swift('Watch/RidePages.swift');
    expect(watch.match(/"[^"\n]*(PRACTICE|[Pp]ractice ride)[^"\n]*"/g) ?? []).toEqual([]);
    expect(watch).toMatch(/"SIMULATED"/);
    expect(watch).toMatch(/A simulated ride is not saved/);
  });

  it('stops the pretend rider while the ride is paused, and rides on when it resumes', () => {
    const steps = ride((t) => t > 60_000 && t <= 180_000);
    const at = (t: number) => steps.find((s) => s.t === t)!;
    expect(at(60_000).fix.spd).toBeGreaterThan(3);
    for (const s of steps.filter((s) => s.t > 70_000 && s.t <= 180_000)) {
      expect(s.reading.power).toBe(0);
      expect(s.reading.cad).toBe(0);
      // Slow enough that the real ride's rule for resuming by itself is never met.
      expect(s.fix.spd).toBeLessThan(THRESHOLDS.resumeRidingOffMps);
    }
    expect(at(180_000).fix.spd).toBe(0);
    // Standing still: the position no longer moves.
    expect(at(150_000).fix.lat).toBeCloseTo(at(180_000).fix.lat, 7);
    // Resumed, it rides on.
    expect(at(240_000).fix.spd).toBeGreaterThan(3);
    expect(at(240_000).reading.power).toBeGreaterThan(0);
  });

  it('paused from the watch, stays paused, so End from the watch ends it; resumed, it rides on', () => {
    // The ride, as the hub runs it: paused by the watch's command; the real ride's rule for resuming by itself (riding
    // faster than THRESHOLDS.resumeRidingOffMps for THRESHOLDS.resumeRidingOffS seconds) applied to the pretend rider.
    let st: 'recording' | 'paused' | 'idle' = 'recording';
    const ended = vi.fn();
    const controls: RideControls = { state: () => st, start: vi.fn(), pause: () => { st = 'paused'; }, resume: () => { st = 'recording'; }, lap: vi.fn(), end: (t) => { ended(t); st = 'idle'; }, page: vi.fn(), lights: vi.fn(), setField: vi.fn(), heartRate: vi.fn() };
    const link = new WatchLink(undefined, controls);
    const sim = new PracticeRide(250);
    let fastSince: number | undefined;
    const second = (t: number) => {
      const s = sim.step(t, st === 'paused');
      if (st !== 'paused') return;
      if ((s.fix.spd ?? 0) < THRESHOLDS.resumeRidingOffMps) fastSince = undefined;
      else if (fastSince == null) fastSince = t;
      else if (t - fastSince >= THRESHOLDS.resumeRidingOffS * 1000) st = 'recording';
    };
    for (let t = 1000; t <= 60_000; t += 1000) second(t);
    link.take({ t: 60_500, k: 'cmd', c: 'pause', id: 'p1' });
    expect(st).toBe('paused');
    for (let t = 61_000; t <= 240_000; t += 1000) second(t);
    expect(st).toBe('paused');
    link.take({ t: 240_500, k: 'cmd', c: 'resume', id: 'r1' });
    let moved = 0;
    for (let t = 241_000; t <= 300_000; t += 1000) moved = sim.step(t, false).fix.spd ?? 0;
    expect(moved).toBeGreaterThan(3);
    link.take({ t: 300_500, k: 'cmd', c: 'pause', id: 'p2' });
    for (let t = 301_000; t <= 330_000; t += 1000) second(t);
    link.take({ t: 330_500, k: 'cmd', c: 'end', id: 'e1' });
    expect(ended).toHaveBeenCalledWith(330_500);
    expect(st).toBe('idle');
  });

  it('passes the paused state from the hub to the pretend rider and stops the pretend cars', () => {
    const hub = readFileSync(new URL('./hub.ts', import.meta.url), 'utf8');
    expect(hub).toMatch(/const paused = this\.rec\.state === 'paused'/);
    expect(hub).toMatch(/\.step\(now, paused\)/);
    expect(hub).toMatch(/this\.radarReport\(.practice-radar., now, !paused &&/);
  });
});

describe('item 2: voice and tones with the phone locked', () => {
  const port = () => ({ soundSay: vi.fn(async () => undefined), soundNotes: vi.fn(async () => undefined) }) satisfies SoundPort;
  const web = () => ({ say: vi.fn(), notes: vi.fn() });

  it('asks the app\'s own side for every sound, which plays on with the screen locked', () => {
    const p = port(), w = web();
    const s = new Sound(p, () => false, w);
    s.say('Right turn in 200 feet');
    s.chime([660, 880], 0.2);
    expect(p.soundSay).toHaveBeenCalledWith({ words: 'Right turn in 200 feet' });
    expect(p.soundNotes).toHaveBeenCalledTimes(1);
    expect((p.soundNotes.mock.calls[0] as unknown as [{ notes: unknown[] }])[0].notes).toHaveLength(2);
    // Never the page's own sound, which stops when the phone locks.
    expect(w.say).not.toHaveBeenCalled();
    expect(w.notes).not.toHaveBeenCalled();
  });

  it('is silent when sounds are off', () => {
    const p = port(), w = web();
    const s = new Sound(p, () => true, w);
    s.say('Car behind');
    s.notes([{ hz: 440, at: 0, len: 0.2, loud: 0.5 }]);
    s.chime([660], 0.2);
    const n = new Sound(undefined, () => true, w);
    n.say('Car behind');
    expect(p.soundSay).not.toHaveBeenCalled();
    expect(p.soundNotes).not.toHaveBeenCalled();
    expect(w.say).not.toHaveBeenCalled();
  });

  it('declares background audio, ducks music and lets the sound go after each line', () => {
    const plist = swift('App/Info.plist');
    expect(plist).toMatch(/<key>UIBackgroundModes<\/key>\s*<array>[\s\S]*<string>audio<\/string>/);
    const rs = swift('App/RideSound.swift');
    expect(rs).toMatch(/\.playback/);
    expect(rs).toMatch(/\.duckOthers/);
    expect(rs).toMatch(/setActive\(false, options: \.notifyOthersOnDeactivation\)/);
    const hub = readFileSync(new URL('./hub.ts', import.meta.url), 'utf8');
    expect(hub).toMatch(/new Sound\(native as SoundPort \| undefined, \(\) => !!this\.settings\.soundOff\)/);
  });
});

describe('item 3: the turn sign on the workout page', () => {
  it('shows within the warning distance or off the route, and clears otherwise', () => {
    expect(turnSignDue('on', 2000)).toBe(false);
    expect(turnSignDue('on', TURN_BAND_M + 1)).toBe(false);
    expect(turnSignDue('on', TURN_BAND_M)).toBe(true);
    expect(turnSignDue('on', 30)).toBe(true);
    expect(turnSignDue('off', 5000)).toBe(true);
    expect(turnSignDue('on', undefined)).toBe(false);
    // The watch shows its turn band by the same distance.
    expect(WATCH.turnCloseM).toBe(TURN_BAND_M);
  });

  it('draws no map on the workout page, on the phone or the watch', () => {
    const wk = readFileSync(new URL('./ui/Workouts.tsx', import.meta.url), 'utf8');
    expect(wk).not.toMatch(/MapBlock|MapStill/);
    const ride = readFileSync(new URL('./ui/Ride.tsx', import.meta.url), 'utf8');
    expect(ride).toMatch(/if \(onWorkout && !turnSignDue\(/);
    const pages = swift('Watch/Pages.swift');
    const workout = pages.slice(pages.indexOf('struct WorkoutPage'), pages.indexOf('struct TurnBand'));
    expect(workout).not.toMatch(/MapDrawing|MapPage/);
    expect(workout).toMatch(/TurnBand\(/);
  });
});

describe('items 4 and 5: the watch look', () => {
  const looks: Theme[] = ['day', 'night', 'black', 'red'];
  it('maps every phone look and every choice', () => {
    for (const phone of looks) {
      for (const c of WATCH_LOOK_CHOICES) {
        const lk = watchLookFor(c.id, phone);
        const want = c.id === 'follow' ? phone : c.id;
        expect(lk.map, `${phone} / ${c.id}`).toBe(want);
        expect(lk.red, `${phone} / ${c.id}`).toBe(want === 'red');
      }
      expect(watchLookFor(undefined, phone)).toEqual(watchLookFor('follow', phone));
    }
    expect(WATCH_LOOK_CHOICES.map((c) => c.name)).toEqual(['Follow the phone', 'Day', 'Night', 'Black', 'Red night']);
  });

  it('turns every watch screen red in Red night, from the root of the app', () => {
    const pages = swift('Watch/Pages.swift');
    const root = pages.slice(pages.indexOf('struct RootView'), pages.indexOf('struct SplashView'));
    // Every screen is chosen inside RootView, and the red filter is on RootView itself.
    for (const v of ['SplashView', 'CheckView', 'FieldChooserView', 'SummaryView', 'ReadyView', 'ConfirmEndView', 'CarView', 'RemoteView', 'MusicView', 'PausedView', 'WaitingView', 'WristDownView', 'RidePager']) expect(root).toContain(`${v}(`);
    expect(root).toMatch(/\.modifier\(RedNight\(on: m\.red\)\)/);
    // No screen escapes it as a sheet or a cover of its own.
    const all = ['Watch/Pages.swift', 'Watch/RidePages.swift', 'Watch/Check.swift', 'Watch/App.swift'].map(swift).join('\n');
    expect(all).not.toMatch(/\.sheet\(|\.fullScreenCover\(|\.alert\(|\.confirmationDialog\(/);
    // The splash, before the phone has said, remembers the last look.
    expect(swift('Watch/Model.swift')).toMatch(/UserDefaults\.standard\.bool\(forKey: "redLook"\)/);
  });

  it('draws the map in the four looks, from the boards', () => {
    const rp = swift('Watch/RidePages.swift');
    for (const c of ['0xf3efe4', '0x1b4a8f', '0xffe14d', '0x7a2d00', '0x1746c9']) expect(rp).toContain(c);
    for (const l of ['"day"', '"night"', '"red"']) expect(rp).toContain(`case ${l}`);
    // In Red night the road ridden is dotted, so it differs by shape as well as shade.
    expect(rp).toMatch(/riddenDots: true/);
  });
});

describe('item 6: the picture of the watch on the phone', () => {
  const s = { ...loadSettings(), watchLook: 'night' as const, theme: 'black' as const };
  const pages = startingWatchPages();

  it('draws from the same pages, fields and look the watch is sent', () => {
    const f = previewFrame({ pages, selectedId: 'w-four', settings: s, now: 1 });
    const shown = previewPages(pages, 'w-four');
    expect(f.wp).toEqual(shown.map((p) => ({ id: p.id, kind: p.kind, f: p.fields })));
    expect(f.lk).toEqual({ m: 'night', red: false });
    const lk = watchLookFor(s.watchLook, s.theme);
    expect(f.lk).toEqual({ m: lk.map, red: lk.red });
    for (const p of shown) for (const id of p.fields) expect(f.fv?.[id]).toBeDefined();
    // The values are worked out by the same function the ride's frames use.
    expect(watchFieldValues).toBeTypeOf('function');
    expect(readFileSync(new URL('./hub.ts', import.meta.url), 'utf8')).toMatch(/look: \(\(lk\) => \(\{ m: lk\.map, red: lk\.red \}\)\)\(watchLookFor\(this\.settings\.watchLook, this\.settings\.theme\)\)/);
  });

  it('shows a hidden page while it is being edited, never the music page', () => {
    const hidden = pages.map((p) => (p.id === 'w-four' ? { ...p, hidden: true } : p));
    expect(previewPages(hidden, 'w-four').some((p) => p.id === 'w-four')).toBe(true);
    expect(previewPages(hidden, 'w-key').some((p) => p.id === 'w-four')).toBe(false);
    expect(previewPages(pages, 'w-key').some((p) => p.kind === 'music')).toBe(false);
  });

  it('names the field tapped, and reads the tap map the watch views paint', () => {
    expect(placeCard({ id: 'a', kind: 'four', fields: ['p3', 'hr', 'cad', 'spd'] }, 0)).toEqual({ where: 'Top left field', what: 'Power · 3 s' });
    expect(placeCard({ id: 'a', kind: 'key', fields: ['p3', 'hr', 'spd'] }, 0)?.where).toBe('Large field');
    expect(placeCard({ id: 'a', kind: 'map', fields: [] }, 0)).toBeUndefined();
    HIT_COLORS.forEach(([r, g, b], i) => expect(placeOfPixel(r, g, b)).toBe(i));
    expect(placeOfPixel(0, 0, 0)).toBeUndefined();
    expect(placeOfPixel(255, 255, 255)).toBeUndefined();
    expect(placeOfPixel(0x35, 0xd0, 0x7f)).toBeUndefined();
    // The same colors, in the same order, in the watch's views.
    expect(swift('Watch/RidePages.swift')).toMatch(/\[Color\(red: 1, green: 0, blue: 0\), Color\(red: 0, green: 1, blue: 0\), Color\(red: 0, green: 0, blue: 1\), Color\(red: 1, green: 0, blue: 1\)\]/);
    expect(Math.max(...Object.values(WATCH_KINDS).map((k) => k.fields))).toBeLessThanOrEqual(HIT_COLORS.length);
  });

  it('is the watch\'s own drawing, built into the iPhone app', () => {
    const pbx = swift('App.xcodeproj/project.pbxproj');
    const appSources = pbx.slice(pbx.indexOf('504EC3001FED79650016851F /* Sources */ = {'), pbx.indexOf('runOnlyForDeploymentPostprocessing', pbx.indexOf('504EC3001FED79650016851F /* Sources */ = {')));
    for (const f of ['Model.swift', 'Pages.swift', 'RidePages.swift', 'Style.swift', 'RideWatchPicture.swift']) expect(appSources).toContain(`${f} in Sources`);
    expect(swift('App/RideWatchPicture.swift')).toMatch(/ImageRenderer\(content: WatchPicture\(\)/);
    const pages = swift('Watch/Pages.swift');
    // The watch's pager and the phone's picture draw the one view.
    expect(pages.slice(pages.indexOf('struct RidePager'), pages.indexOf('struct RideFace'))).toMatch(/RideFace\(\)/);
    expect(pages.slice(pages.indexOf('struct WatchPicture'))).toMatch(/RideFace\(\)/);
  });
});

describe('item 7: the crown in the field list', () => {
  it('moves one field for each click, stops at the ends, and starts on the current field', () => {
    const rp = swift('Watch/RidePages.swift');
    const chooser = rp.slice(rp.indexOf('struct FieldChooserView'));
    expect(chooser).toMatch(/\.crownTurns\(\$crown/);
    // Each change of the crown's value moves one place, whatever its size; the place is held between the list's ends.
    expect(chooser).toContain('at = max(0, min(Double(list.count - 1), at + (new > old ? 1 : -1)))');
    // It opens on the field now in that place.
    expect(chooser).toContain('at = Double(list.firstIndex { $0.0 == current } ?? 0)');
    expect(swift('Watch/Style.swift')).toMatch(/digitalCrownRotation\(value, from: from, through: through, by: 1,/);
  });
});

describe('item 8: the mark on the watch-face tile', () => {
  it('has a full-color mark and a single-color one, both small enough for a tile', () => {
    const dir = new URL('../ios/App/Tile/Assets.xcassets/', import.meta.url);
    expect(readdirSync(dir)).toEqual(expect.arrayContaining(['Mark.imageset', 'MarkMono.imageset']));
    expect(readFileSync(new URL('MarkMono.imageset/Contents.json', dir), 'utf8')).toMatch(/"template-rendering-intent"\s*:\s*"template"/);
    for (const f of ['Mark.imageset/Mark@2x.png', 'MarkMono.imageset/MarkMono@2x.png']) {
      const png = readFileSync(new URL(f, dir));
      const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
      expect(w).toBeLessThanOrEqual(120);
      expect(h).toBeLessThanOrEqual(120);
    }
    const tile = swift('Tile/CockpitTile.swift');
    expect(tile).toMatch(/widgetRenderingMode/);
    expect(tile).not.toMatch(/Image\("Mark"\)\.resizable\(\)\.scaledToFit\(\)\.(frame|widgetAccentable)/);
  });
});
