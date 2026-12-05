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
  dawn: { sky: ['#3f66cc', '#9a8ce0', '#ffa0a8', '#ffd68c'], glow: ['255,210,140', 0.9], hills: ['#6f74b8', '#555ca2', '#40478a', '#2b3268'], stars: 0.2,
    track: 'rgba(255,255,255,.22)', halo: '255,200,150', ticks: '#fff3ea', greet: '#ffe9dc', word: '#ffd9b0', lightLogo: false },
  day: { sky: ['#1a6ff0', '#47a0ff', '#9cd3ff', '#e8f6ff'], glow: ['255,250,215', 0.5], hills: ['#5a98c4', '#44a066', '#338553', '#22663c'], stars: 0,
    track: 'rgba(255,255,255,.35)', halo: '255,255,255', ticks: '#0b2a55', greet: '#0b2a55', word: '#08537a', lightLogo: true },
  dusk: { sky: ['#1a2478', '#55369e', '#d4507c', '#ffa055'], glow: ['255,145,70', 0.95], hills: ['#3c3278', '#2e2764', '#221d50', '#17133c'], stars: 0.55,
    track: '#2a2a5a', halo: '255,150,90', ticks: '#e8c6d6', greet: '#e8c6d6', word: '#FF9636', lightLogo: false },
  night: { sky: ['#050c26', '#0b1e4c', '#133576', '#1d4a98'], glow: ['130,175,255', 0.3], hills: ['#14397a', '#0e2d64', '#0a2250', '#06183c'], stars: 1,
    track: '#2a4470', halo: '25,198,232', ticks: '#b9c9e6', greet: '#c9d6ee', word: '#2fd8ff', lightLogo: false },
  wet: { sky: ['#4a6896', '#6e8cba', '#9db6d8', '#c9d8ec'], glow: ['225,235,250', 0.35], hills: ['#4f7488', '#3f6276', '#305064', '#223e50'], stars: 0,
    track: 'rgba(255,255,255,.25)', halo: '220,235,255', ticks: '#eef3fa', greet: '#f4f7fc', word: '#9fe6ff', lightLogo: false },
  wetNight: { sky: ['#0f1a36', '#1c2d54', '#2a426e', '#3a5888'], glow: ['150,180,230', 0.25], hills: ['#20385a', '#192e4e', '#122440', '#0b1a30'], stars: 0,
    track: '#2a4470', halo: '150,190,230', ticks: '#b9c9e6', greet: '#c9d6ee', word: '#2fd8ff', lightLogo: false },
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
