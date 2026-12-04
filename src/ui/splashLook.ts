/**
 * The splash's sky follows the time of day where the rider is, and the weather when the kept forecast is fresh:
 * dawn and dusk are the hour either side of sunrise and sunset; rain or heavy cloud gives the wet sky, by day or after dark.
 * Every color of every look is in this one table.
 */
import type { Period, Sky } from '../weather';

export type SplashKind = 'dawn' | 'day' | 'dusk' | 'night' | 'wet' | 'wetNight';

export interface SplashLook {
  /** The sky from top to horizon. */
  sky: [string, string, string, string];
  /** The glow over the hills: a color and how strong. */
  glow: [string, number];
  /** The hills, back to front. */
  hills: [string, string, string, string];
  /** How bright the stars are; 0 for none. */
  stars: number;
  /** The ring's faint track, the halo behind it, and the tick marks and bezel. */
  track: string; halo: string; ticks: string;
  /** The greeting and the COCKPIT word. */
  greet: string; word: string;
  /** Use the logo made for a light background (dark lettering); the words then get a light edge instead of a shadow. */
  lightLogo: boolean;
}

export const SPLASH_LOOKS: Record<SplashKind, SplashLook> = {
  dawn: { sky: ['#3a5da8', '#8c86c4', '#f0a8a4', '#ffd9a0'], glow: ['255,215,150', 0.8], hills: ['#6a6fa6', '#4f5690', '#3a4176', '#262c58'], stars: 0.2,
    track: 'rgba(255,255,255,.22)', halo: '255,200,150', ticks: '#fff3ea', greet: '#ffe9dc', word: '#ffd9b0', lightLogo: false },
  day: { sky: ['#1f63c7', '#4e93e3', '#9cc9f2', '#e6f3ff'], glow: ['255,250,220', 0.45], hills: ['#4f86a8', '#3f7a5c', '#2f6447', '#1f4a34'], stars: 0,
    track: 'rgba(255,255,255,.35)', halo: '255,255,255', ticks: '#0b2a55', greet: '#0b2a55', word: '#08537a', lightLogo: true },
  dusk: { sky: ['#0d1440', '#3b2a66', '#a3486a', '#ff8a4b'], glow: ['255,140,70', 0.8], hills: ['#2b2450', '#1f1a3e', '#16122e', '#0c0a1e'], stars: 0.55,
    track: '#2a2a5a', halo: '255,150,90', ticks: '#e8c6d6', greet: '#e8c6d6', word: '#FF9636', lightLogo: false },
  night: { sky: ['#020611', '#06122a', '#0b2147', '#123063'], glow: ['120,160,255', 0.18], hills: ['#0b2147', '#081a3a', '#06142e', '#030b1c'], stars: 1,
    track: '#1e3358', halo: '25,198,232', ticks: '#9fb2d4', greet: '#9fb2d4', word: '#19C6E8', lightLogo: false },
  wet: { sky: ['#3d4a5e', '#5b6a80', '#7f8ea3', '#a8b5c6'], glow: ['220,230,245', 0.25], hills: ['#4c5a66', '#3e4c57', '#303d47', '#222d36'], stars: 0,
    track: 'rgba(255,255,255,.25)', halo: '220,235,255', ticks: '#eef3fa', greet: '#f4f7fc', word: '#9fe6ff', lightLogo: false },
  wetNight: { sky: ['#0a0f1a', '#141c2b', '#1e2a3d', '#2a3850'], glow: ['150,170,210', 0.15], hills: ['#1a2433', '#141c28', '#0e141e', '#080c14'], stars: 0,
    track: '#1e3358', halo: '150,190,230', ticks: '#9fb2d4', greet: '#9fb2d4', word: '#19C6E8', lightLogo: false },
};

/** Motion: how often a clear night's splash has a shooting star (0 to 1). */
export const SPLASH_MOTION = { shootingStarChance: 0.5 } as const;

/** Skies counted as wet for the splash: rain, storms, snow, fog and heavy cloud. */
const WET: Sky[] = ['rain', 'storm', 'snow', 'fog', 'overcast'];
/** Skies that also get falling rain drawn. */
export const RAINING: Sky[] = ['rain', 'storm'];

export function splashKind(period: Period, sky: Sky, fresh: boolean): SplashKind {
  if (fresh && WET.includes(sky)) return period === 'night' ? 'wetNight' : 'wet';
  return period;
}
