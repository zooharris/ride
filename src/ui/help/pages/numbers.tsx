import type { Article } from '../articles';
import { GLOSSARY } from '../../glossary';

/**
 * The pages of "The numbers, explained" (23 Dec 2026): one short page for each figure, in groups, in place of one long
 * list folded at the foot. The words are the glossary's own (ui/glossary.ts), so a figure is explained here exactly as it
 * is where it appears in the app. Where a lesson teaches the figure in full, the page leads to it.
 */
type Key = keyof typeof GLOSSARY;
const RIDER = 'You as a rider', RIDE = 'A single ride', TIME = 'Your training over time', MORNING = 'Each morning';
const LESSON: Partial<Record<Key, [string, string]>> = {
  ftp: ['ftp-steady-state', 'FTP: your steady-state power'], verifiedFtp: ['ftp-verified', 'Why a tested FTP can be wrong, and what “verified” means'],
  stc: ['stc', 'STC: the work you can do above FTP'], recovery: ['stc-recovery', 'Recovery: how STC comes back'],
  zones: ['zones', 'Zones, and where they come from'], lthr: ['zones', 'Zones, and where they come from'], vt: ['zones', 'Zones, and where they come from'],
  ownPower: ['effective-power', 'Effective Power'], ownIntensity: ['effective-intensity', 'Effective Intensity: pacing a ride'],
  ownLoad: ['effective-load', 'Effective Load, fitness, fatigue and form'], fitness: ['effective-load', 'Effective Load, fitness, fatigue and form'],
  fatigue: ['effective-load', 'Effective Load, fitness, fatigue and form'], form: ['effective-load', 'Effective Load, fitness, fatigue and form'],
  np: ['both-metrics', 'Antogo’s metrics and conventional metrics'], intensity: ['both-metrics', 'Antogo’s metrics and conventional metrics'], tss: ['both-metrics', 'Antogo’s metrics and conventional metrics'],
  peakStc: ['stc-demand', 'STC demand: choosing a ride you can finish'], stcDemand: ['stc-demand', 'STC demand: choosing a ride you can finish'],
  ef: ['reading-an-activity', 'Reading an activity'], drift: ['reading-an-activity', 'Reading an activity'],
};
const GROUPS: Array<[string, Key[]]> = [
  [RIDER, ['ftp', 'verifiedFtp', 'stc', 'recovery', 'lthr', 'zones', 'vt', 'vo2max', 'powerCurve']],
  [RIDE, ['ownPower', 'ownIntensity', 'ownLoad', 'np', 'intensity', 'tss', 'runLoad', 'peakStc', 'stcDemand', 'ef', 'drift', 'effort']],
  [TIME, ['fitness', 'fatigue', 'form', 'ramp']],
  [MORNING, ['readiness', 'hrv', 'sleep', 'restingHr']],
];
const sentence = (t: string) => (/[.!?]$/.test(t) ? t : `${t}.`);
const slug = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

export const NUMBERS_PAGES: Article[] = GROUPS.flatMap(([group, keys]) => keys.map((k): Article => {
  const lesson = LESSON[k];
  // The first sentence leads; the rest follows. The glossary's own words, so the page says what the app says.
  const parts = () => { const t = GLOSSARY[k].long, cut = t.search(/[.!?] (?=[A-Z“])/); return cut < 0 ? [t, ''] : [t.slice(0, cut + 1), t.slice(cut + 2)]; };
  return {
    id: `numbers-${slug(k)}`, topic: 'after', parent: 'numbers', group, title: GLOSSARY[k].term,
    get summary() { return sentence(GLOSSARY[k].short); },
    related: [],
    body: () => {
      const [first, rest] = parts();
      return (
        <>
          <p class="h-lead">{first}</p>
          {rest && <p>{rest}</p>}
          {lesson && !/The lesson “/.test(rest) && <p>The lesson <a href={`#/help/${lesson[0]}`}>{lesson[1]}</a> explains it in full.</p>}
          {lesson && /The lesson “/.test(rest) && <p><a href={`#/help/${lesson[0]}`}>Open the lesson “{lesson[1]}”.</a></p>}
        </>
      );
    },
  };
}));
