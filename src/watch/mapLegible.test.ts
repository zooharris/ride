/**
 * The watch map made legible (brief of 10 Dec, late night): which roads the phone sends, how far out, with their kinds
 * and names; and the watch's own rules (MapLogic.swift), which are tested on the build machine by
 * ios/App/WatchTests/main.swift and checked here to be the ones the brief asks for.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { KIND_RADIUS_M, NAME_RADIUS_M, kindOf, metresBetween, roadsMessage, type LatLon, type NamedWay, type Way } from './roads';

const swift = (f: string) => readFileSync(new URL(`../../ios/App/${f}`, import.meta.url), 'utf8');
const at: LatLon = [38.95, -77.35];
const off = (north: number, east: number): LatLon => [at[0] + north / 110540, at[1] + east / (111320 * Math.cos((at[0] * Math.PI) / 180))];
const line = (n: number, len = 400): LatLon[] => Array.from({ length: 21 }, (_, i) => off(n, -len / 2 + (i * len) / 20));

describe('the roads sent to the watch', () => {
  it('sorts the tiles\' ways into the five kinds the watch draws, leaving out sidewalks and steps', () => {
    expect(kindOf('motorway')).toBe(0);
    expect(kindOf('primary')).toBe(0);
    expect(kindOf('motorway', undefined, true)).toBe(1);
    expect(kindOf('tertiary')).toBe(1);
    expect(kindOf('minor')).toBe(2);
    expect(kindOf('service')).toBe(3);
    expect(kindOf('path', 'cycleway')).toBe(4);
    expect(kindOf('track')).toBe(4);
    expect(kindOf('path', 'footway')).toBeUndefined();
    expect(kindOf('path', 'steps')).toBeUndefined();
  });

  it('sends each kind only as far out as the widest view that draws it', () => {
    const ways: Way[] = [];
    for (const k of [0, 1, 2, 3, 4] as const) for (const d of [200, 800, 2000]) ways.push({ k, p: line(d) });
    const msg = roadsMessage(ways, [], at);
    for (let i = 0; i < msg.l.length; i++) {
      const near = Math.min(...msg.l[i].map((p) => metresBetween(p, at)));
      expect(near).toBeLessThanOrEqual(KIND_RADIUS_M[msg.k[i]]);
    }
    expect(msg.k.filter((k) => k === 0).length).toBe(3);
    expect(msg.k.filter((k) => k === 3).length).toBe(1);
    expect(msg.k).toHaveLength(msg.l.length);
    // Main roads first, so the limit leaves out the small roads far out.
    expect(msg.k[0]).toBe(0);
  });

  it('names main and connecting roads, and residential streets only near the rider', () => {
    const names: NamedWay[] = [{ k: 0, n: 'Leesburg Pike', p: line(2500) }, { k: 1, n: 'Sunset Hills Road', p: line(300) }, { k: 2, n: 'Far Court', p: line(1000) }, { k: 2, n: 'Near Court', p: line(200) }];
    const msg = roadsMessage([], names, at);
    expect(msg.n.map((x) => x[1]).sort()).toEqual(['Leesburg Pike', 'Near Court', 'Sunset Hills Road']);
    expect(NAME_RADIUS_M[3]).toBe(0);
  });

  it('names trails and bike paths too (11 Dec, afternoon)', () => {
    const msg = roadsMessage([], [{ k: 4, n: 'Washington and Old Dominion Railroad Regional Park Trail', p: line(600) }], at);
    expect(msg.n.map((x) => [x[0], x[1]])).toEqual([[4, 'Washington and Old Dominion Railroad Regional Park Trail']]);
    expect(NAME_RADIUS_M[4]).toBeGreaterThan(0);
  });

  it('keeps within the size limit', () => {
    const ways: Way[] = Array.from({ length: 400 }, (_, i) => ({ k: 2 as const, p: line((i % 40) * 30, 2400) }));
    const msg = roadsMessage(ways, [], at, { maxPoints: 1000 });
    expect(msg.l.reduce((a, l) => a + l.length, 0)).toBeLessThanOrEqual(1000);
  });
});

describe('the watch map\'s rules (MapLogic.swift)', () => {
  const logic = swift('Watch/MapLogic.swift');
  it('draws roads by importance at each zoom, with an edge only on main roads', () => {
    expect(logic).toMatch(/case \(0, _\): return RoadStyle\(width: [\d.]+, edge: [\d.]+\)/);
    expect(logic).toMatch(/case \(2, \.far\): return nil/);
    expect(logic).toMatch(/case \(3, _\): return nil/);
    expect(logic).toMatch(/case \(4, \.far\): return ridden \?/);
    // Square ends, never rounded into blobs.
    expect(swift('Watch/RidePages.swift')).toMatch(/lineCap: \.butt/);
  });
  it('names the next turn\'s street in the banner, never the street the rider is on (11 Dec, afternoon)', () => {
    const rp = swift('Watch/RidePages.swift');
    const says = rp.slice(rp.indexOf('enum BannerSays'), rp.indexOf('struct MapBannerView'));
    expect(says).toMatch(/case turn\(kind: String, distance: String, road: String\?\)/);
    expect(says).toMatch(/case ride\(time: String, distance: String\)/);
    expect(says).not.toMatch(/onRoad|myName/);
    // Names along their own roads, fewer as the view zooms out; the rider's street level beside the pointer.
    expect(logic).toMatch(/static func place\(roads: \[Road\]/);
    expect(logic).toMatch(/let maxNames = \[5, 7, 8\]\[sc\.zoom\.rawValue\]/);
    expect(logic).toMatch(/static func join\(_ pieces: \[\[CGPoint\]\]/);
  });
  it('keeps the watch\'s clock corner clear on the map and on Ready', () => {
    const rp = swift('Watch/RidePages.swift');
    // The map's banner runs across the top under the clock, so the clock is always on a dark ground: no shading.
    expect(rp).toMatch(/MapBannerView\(says: says, look: m\.mapLook, height: bh\)/);
    expect(rp).not.toMatch(/RadialGradient/);
    expect(rp).toMatch(/blocks: \[lay\.pillBlock, lay\.footPill, lay\.dotsBlock\]/);
    const pages = swift('Watch/Pages.swift');
    expect(pages).toMatch(/ClockCorner\.keepClear\(screen\)/);
    // Our own time of day is gone from the top line: the watch's clock shows it.
    const top = pages.slice(pages.indexOf('struct TopLine'), pages.indexOf('struct RidePager'));
    expect(top).not.toMatch(/timeOfDay/);
    // The workout page's turn band, the Remote's and Music's headers and End the ride? keep left of the clock.
    expect(pages.match(/clearOfClock\(/g)?.length).toBeGreaterThanOrEqual(4);
  });
  it('has the Swift tests run on the build machine', () => {
    expect(readFileSync(new URL('../../.github/workflows/watch-pictures.yml', import.meta.url), 'utf8')).toMatch(/swiftc -o \/tmp\/maptests ios\/App\/Watch\/MapLogic\.swift ios\/App\/Watch\/ReadyLogic\.swift ios\/App\/WatchTests\/main\.swift/);
  });
});

describe('the roads, packed for the trip to the watch', () => {
  it('unpacks to the same lines, to about a metre', async () => {
    const { pack, unpack } = await import('./roads');
    const msg = roadsMessage([{ k: 1, p: line(300) }, { k: 2, p: line(-500, 800) }], [{ k: 1, n: 'Main St', p: line(300) }], at);
    const back = unpack(JSON.parse(JSON.stringify(pack(msg))));
    expect(back.k).toEqual(msg.k);
    back.l.forEach((l, i) => l.forEach((p, j) => expect(metresBetween(p, msg.l[i][j])).toBeLessThan(1.5)));
    expect(back.n[0][1]).toBe('Main St');
    expect(JSON.stringify(pack(msg)).length).toBeLessThan(JSON.stringify(msg).length * 0.6);
  });
});

describe('the Remote\'s row for the phone\'s page (25 Dec)', () => {
  it('says whose page it is and which way in words, never as arrows that read as a swipe', () => {
    const pages = swift('Watch/Pages.swift');
    const remote = pages.slice(pages.indexOf('struct RemoteView'), pages.indexOf('struct Tile'));
    expect(remote).toMatch(/PAGE ON YOUR IPHONE[\s\S]*"PREVIOUS"[\s\S]*phonePage\(-1\)[\s\S]*"NEXT"[\s\S]*phonePage\(1\)/);
    expect(remote).not.toMatch(/[‹›]/);
  });
  it('is felt on the wrist only when the phone answers that it can turn the page', () => {
    expect(swift('Watch/Model.swift')).toMatch(/guard r\.reached, r\.ok, r\.awake else \{ return \}\s*Task \{ @MainActor in self\?\.tap\(\.phonePage\) \}/);
    expect(swift('Watch/Haptics.swift')).toMatch(/\.phonePage: \[\(\.click, 0\)\]/);
  });
});

describe('the corrections of 11 Dec', () => {
  const rp = swift('Watch/RidePages.swift');
  it('names the road the rider is on beside the pointer, and sets a name beside a road the route runs along', () => {
    const logic = swift('Watch/MapLogic.swift');
    expect(logic).toMatch(/The rider's own street: level, beside the pointer, right \(or left if the right is blocked\)/);
    expect(logic).toMatch(/A road the route or the road ridden runs along is named beside it, not on it/);
  });
  it('stops the screen edge short of the clock; on the map the banner lies under the clock instead (11 Dec, afternoon)', () => {
    const style = swift('Watch/Style.swift');
    expect(style).toMatch(/struct ScreenEdge[\s\S]*lineCap: \.round[\s\S]*ClockCorner\.edge/);
    // No box cut out of the edge (25 Dec).
    expect(style).not.toMatch(/destinationOut/);
    expect(style).not.toMatch(/RoundedRectangle\(cornerRadius: 98 \* k, style: \.continuous\)\.strokeBorder\(edge/);
    expect(rp).not.toMatch(/RadialGradient\(/);
    expect(rp).not.toMatch(/RoundedRectangle\(cornerRadius: 16 \* k\)\.fill\(Color\.black\)\s*\.frame\(width: g\.size\.width \* 0\.255/);
  });
});

describe('the workout page\'s turn band', () => {
  it('never cuts the turn\'s words with dots: full, abbreviated, then the road alone', () => {
    const pages = swift('Watch/Pages.swift');
    const band = pages.slice(pages.indexOf('struct TurnBand'));
    expect(band).toMatch(/ViewThatFits\(in: \.horizontal\)[\s\S]*MapLogic\.abbreviate\(t\.words[\s\S]*MapLogic\.abbreviate\(t\.road/);
  });
});

describe('Red night leaves nothing green, blue or grey-dark on the watch (11 Dec)', () => {
  it('draws the workout standing, the workout shape, the splash ring, the logos and Ride saved in white, which the filter makes red', () => {
    const pages = swift('Watch/Pages.swift'), rp = swift('Watch/RidePages.swift');
    expect(pages).toMatch(/standingColor\(_ s: String\?, red: Bool = false\) -> Color \{[\s\S]*?if red \{ return \.white \}/);
    expect(pages.match(/standingColor\([^)]*\)/g)!.filter((c) => !c.includes('red:') && !c.includes('_ s'))).toEqual([]);
    expect(pages).toMatch(/if m\.red { return Color\.white\.opacity/);
    expect(pages).toMatch(/colors: m\.red \? \[\.white, \.white\] : Self\.ring/);
    expect(pages).not.toMatch(/Image\("Logo"\)\.resizable/);
    expect(rp).toMatch(/m\.red \? \.white : saved \? Color\(hex: 0x35d07f\)/);
  });
  it('keeps the workout page\'s word for the standing clear of the rounded foot', () => {
    expect(swift('Watch/Pages.swift')).toMatch(/standingColor\(st, red: m\.red\)\)\s*\/\/ Clear of the screen's rounded foot[^\n]*\n\s*\.padding\(\.bottom, w\.next == nil/);
  });
});

describe('parkland and water (11 Dec)', () => {
  it('sends areas near the rider, simplified rather than dropped, within the budget, naming the larger ones', async () => {
    const { areasNear, ringArea, simplify, AREAS } = await import('./roads');
    const ring = (n: number, e: number, r: number, pts = 400) => Array.from({ length: pts }, (_, i) => off(n + r * Math.sin((i / pts) * 2 * Math.PI), e + r * Math.cos((i / pts) * 2 * Math.PI)));
    const big = ring(200, 200, 300), small = ring(-100, -100, 30), far = ring(5000, 0, 300);
    expect(ringArea(big)).toBeGreaterThan(250000);
    expect(simplify(big, 12).length).toBeLessThan(big.length / 4);
    // A closed ring (first point again at the end, as the tiles give it) keeps its shape.
    const closed = [...big, big[0]];
    expect(simplify(closed, 12).length).toBeGreaterThan(8);
    const r = areasNear([{ k: 0, p: big, n: 'Lake Fairfax Park' }, { k: 1, p: small }, { k: 1, p: far, n: 'Far Lake' }, { k: 1, p: [off(-100, -100)], n: 'Pond' }], at);
    expect(r.a.map((x) => x[0])).toEqual([0, 1]);
    expect(r.an.map((x) => x[1])).toEqual(['Lake Fairfax Park']);
    expect(r.a.reduce((n, x) => n + x[1].length, 0)).toBeLessThanOrEqual(AREAS.maxPoints);
    const many = Array.from({ length: 40 }, (_, i) => ({ k: 0 as const, p: ring(i * 30, 0, 200, 600) }));
    const m = areasNear(many, at);
    expect(m.a.reduce((n, x) => n + x[1].length, 0)).toBeLessThanOrEqual(AREAS.maxPoints);
    expect(m.a.length).toBe(40);
  });
});

describe('the watch, 11 Dec morning', () => {
  it('never shows the profile name', () => {
    const pages = swift('Watch/Pages.swift') + swift('Watch/RidePages.swift');
    expect(pages).not.toMatch(/frame\?\.prof/);
    expect(pages).toMatch(/Text\("COCKPIT"\)/);
    expect(pages).not.toMatch(/\) PROFILE"/);
  });
  it('draws parks and water under the roads', () => {
    const rp = swift('Watch/RidePages.swift');
    expect(rp.indexOf('Parkland, woods and water, flat under the roads')).toBeLessThan(rp.indexOf('for kind in MapLogic.drawOrder'));
    expect(swift('Watch/Pictures.swift')).toMatch(/"map-middle-a", "map-middle-b", "map-near-a", "map-near-b"/);
  });
});
