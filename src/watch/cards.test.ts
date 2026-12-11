/**
 * Ready as a chooser (brief of 11 Dec, "the watch as the control"): the cards, their order and limits; Start loading the
 * card in view; choices reaching the other device; the route and profile lists; nothing for a rider with no watch.
 */
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { CARDS, cardChoice, outline, watchCards, type CardInput } from './cards';
import { WatchLink, type RideControls, type WatchPort } from './link';
import type { Workout } from '../cycling/engine/types';
import type { Route } from '../engine/route';

const wk = (id: string, name = id): Workout => ({ id, name } as unknown as Workout);
const rt = (id: string, name = id): Route => ({ id, name, added: 0, lat: [38.95, 38.96, 38.97], lon: [-77.35, -77.34, -77.36], ele: [], dist: [0, 1000, 2000], length: 2000, ascent: 30, hasEle: false, cues: [], climbs: [] });
const input = (o: Partial<CardInput> = {}): CardInput => ({
  workouts: Array.from({ length: 15 }, (_, i) => ({ id: `w${i}`, workout: wk(`w${i}`), basis: 'power' as const, added: i, used: i === 3 ? 999 : undefined })),
  routes: Array.from({ length: 14 }, (_, i) => ({ ...rt(`r${i}`), used: i === 7 ? 999 : undefined })),
  profiles: [{ id: 'p1', name: 'Winter' }, { id: 'p2', name: 'Road' }], profileId: 'p1',
  shape: () => ({ mins: 60, shape: Array.from({ length: 40 }, () => [0.025, 0.7] as [number, number]) }),
  ...o,
});

describe('the Ready cards', () => {
  it('come in order: loaded, today, Free ride, workouts (twelve, most recent first), routes (twelve, most recent first)', () => {
    const c = watchCards(input({ loaded: { workout: { id: 'x', workout: wk('x', 'Sweet spot') }, route: rt('rr', 'River loop') }, today: { id: 't', workout: wk('t', 'Endurance') } }));
    expect(c.cards.slice(0, 3).map((x) => x.t)).toEqual(['loaded', 'today', 'free']);
    expect(c.cards.filter((x) => x.t === 'workout')).toHaveLength(CARDS.workouts);
    expect(c.cards.filter((x) => x.t === 'route')).toHaveLength(CARDS.routes);
    expect(c.cards[3].id).toBe('w:w3');
    expect(c.cards.find((x) => x.t === 'route')!.id).toBe('r:r7');
    expect(c.cards[0].rt?.n).toBe('River loop');
    expect(c.cards[0].sh!.length).toBeLessThanOrEqual(CARDS.shapeBars * 2);
    expect(c.routes).toHaveLength(12);
    expect(c.prof).toEqual([['p1', 'Winter'], ['p2', 'Road']]);
  });
  it('leave out today when it is the one loaded, and the loaded card when nothing is', () => {
    const t = { id: 't', workout: wk('t') };
    expect(watchCards(input({ loaded: { workout: { id: 't', workout: wk('t') } }, today: t })).cards.map((x) => x.t).slice(0, 2)).toEqual(['loaded', 'free']);
    expect(watchCards(input({ today: t })).cards[0].t).toBe('today');
  });
  it('draw a route as a small outline, at most 24 points on a 0 to 99 grid', () => {
    const o = outline({ lat: Array.from({ length: 500 }, (_, i) => 38.9 + i * 1e-4), lon: Array.from({ length: 500 }, (_, i) => -77 + Math.sin(i / 50) * 1e-3) });
    expect(o.length).toBeLessThanOrEqual(CARDS.outlinePoints * 2);
    expect(Math.max(...o)).toBeLessThanOrEqual(99);
    expect(Math.min(...o)).toBeGreaterThanOrEqual(0);
  });
  it('cost little to send', () => {
    const c = watchCards(input({ loaded: { workout: { id: 'x', workout: wk('x', 'Sweet spot 3 × 12') }, route: rt('rr') }, today: { id: 't', workout: wk('t') } }));
    expect(JSON.stringify(c).length).toBeLessThan(12000);
  });
});

describe('Start on a card', () => {
  const ctx = { today: { id: 't', workout: wk('t') }, workouts: [{ id: 'w1', workout: wk('w1'), basis: 'power' as const }] };
  it('loads what the card shows, with the route added on the watch, then the ride starts', () => {
    expect(cardChoice('loaded', '', ctx)).toEqual({ workout: undefined, route: undefined });
    expect(cardChoice('loaded', '-', ctx)).toEqual({ workout: undefined, route: null });
    expect(cardChoice('today', '', ctx)).toEqual({ workout: ctx.today, route: null });
    expect(cardChoice('free', 'r9', ctx)).toEqual({ workout: null, route: 'r9' });
    expect(cardChoice('w:w1', '', ctx)).toEqual({ workout: ctx.workouts[0], route: null });
    expect(cardChoice('r:r2', '', ctx)).toEqual({ workout: null, route: 'r2' });
    expect(cardChoice('w:gone', '', ctx)).toBeUndefined();
  });
  it('reaches the phone as one command, acted on once, only with no ride on; route and profile choices too', () => {
    let st: 'idle' | 'recording' = 'idle';
    const startCard = vi.fn(), chooseRoute = vi.fn(), chooseProfile = vi.fn();
    const ride: RideControls = { state: () => st, start: vi.fn(), pause: vi.fn(), resume: vi.fn(), lap: vi.fn(), end: vi.fn(), page: vi.fn(), lights: vi.fn(), setField: vi.fn(), heartRate: vi.fn(), startCard, chooseRoute, chooseProfile };
    const link = new WatchLink(undefined, ride);
    link.take({ t: 5, k: 'cmd', c: 'ride:w:w1|r2', id: 'a' });
    link.take({ t: 5, k: 'cmd', c: 'ride:w:w1|r2', id: 'a' });
    expect(startCard).toHaveBeenCalledTimes(1);
    expect(startCard).toHaveBeenCalledWith('w:w1', 'r2', 5);
    st = 'recording';
    link.take({ t: 6, k: 'cmd', c: 'ride:free|', id: 'b' });
    expect(startCard).toHaveBeenCalledTimes(1);
    link.take({ t: 7, k: 'cmd', c: 'route:-', id: 'c' });
    link.take({ t: 8, k: 'cmd', c: 'profile:p2', id: 'd' });
    expect(chooseRoute).toHaveBeenCalledWith('-');
    expect(chooseProfile).toHaveBeenCalledWith('p2');
  });
  it('the phone loads and starts, as if chosen there; a choice on the phone is what Ready shows first', () => {
    const hub = readFileSync(new URL('../hub.ts', import.meta.url), 'utf8');
    expect(hub).toMatch(/async startCard\(card: string, route: string, at: number\)[\s\S]*?this\.useWorkout[\s\S]*?this\.useRoute[\s\S]*?this\.startRide\(false, at\)/);
    expect(hub).toMatch(/chooseProfile: \(id\) => \{ if \(this\.settings\.profiles\.some\(\(p\) => p\.id === id\)\) this\.useProfile\(id\); \}/);
    const model = readFileSync(new URL('../../ios/App/Watch/Model.swift', import.meta.url), 'utf8');
    expect(model).toMatch(/A new choice on the phone is what Ready shows first\.\s*if c\.cards\.first\(where: \{ \$0\.t == "loaded" \}\) != loadedBefore \{ cardIndex = 0 \}/);
    expect(model).toMatch(/"ride:\\\(card\.id\)\|\\\(addedRoute\[card\.id\] \?\? ""\)"/);
  });
});

describe('nothing for a rider with no watch', () => {
  it('sends no cards without the watch app, and the phone shows nothing new', async () => {
    const port = { watchTake: vi.fn(async () => ({ supported: true, paired: false, installed: false, reachable: false, events: [] })), watchSend: vi.fn(async () => undefined), watchOpen: vi.fn(async () => ({ opened: true })), watchData: vi.fn(async () => undefined) } satisfies WatchPort;
    const link = new WatchLink(port, { state: () => 'idle', start: vi.fn(), pause: vi.fn(), resume: vi.fn(), lap: vi.fn(), end: vi.fn(), page: vi.fn(), lights: vi.fn(), setField: vi.fn(), heartRate: vi.fn() });
    link.sendCards('{"cards":[]}');
    expect(port.watchData).not.toHaveBeenCalled();
    const hub = readFileSync(new URL('../hub.ts', import.meta.url), 'utf8');
    expect(hub).toMatch(/private watchCards\(now: number\): void \{\s*if \(!this\.watch\.present \|\| this\.rec\.state !== 'idle'\) return;/);
  });
});

describe('the watch app project', () => {
  it('builds every Swift file of the watch app', () => {
    const pbx = readFileSync(new URL('../../ios/App/App.xcodeproj/project.pbxproj', import.meta.url), 'utf8');
    const dir = new URL('../../ios/App/Watch/', import.meta.url);
    const { readdirSync } = require('node:fs') as typeof import('node:fs');
    for (const f of readdirSync(dir).filter((x: string) => x.endsWith('.swift'))) expect(pbx, f).toContain(`/* ${f} in Sources */`);
  });
});
