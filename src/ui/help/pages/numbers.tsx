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
  ownPower: ['effective-power', 'Effective Power'], np: ['effective-power', 'Effective Power'], ownIntensity: ['effective-power', 'Effective Power'], ownLoad: ['effective-power', 'Effective Power'],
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
  return {
    id: `numbers-${slug(k)}`, topic: 'after', parent: 'numbers', group, title: GLOSSARY[k].term,
    get summary() { return sentence(GLOSSARY[k].short); },
    related: lesson ? [lesson[0]] : [],
    body: () => (
      <>
        <p class="h-lead">{sentence(GLOSSARY[k].short)}</p>
        <p>{GLOSSARY[k].long}</p>
        {lesson && <p>The lesson <a href={`#/help/${lesson[0]}`}>{lesson[1]}</a> explains it in full.</p>}
      </>
    ),
  };
}));
