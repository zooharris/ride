import type { AthleteNumbers } from '../sync/intervals';
import type { Profile, UnsureNumber } from '../engine/types';
import type { Answered, Box, HistoryHints } from './screens/Onboarding';

/**
 * What the rider has answered in set-up, kept while the page is loaded again (25 Dec 2026). In this tab of this browser
 * only: it goes when set-up is finished, when a backup is restored instead, and when the tab is closed. Never a key: the
 * page for connecting Intervals.icu is not kept, and starts again.
 */
const KEY = 'antogo.setup.1';
export interface SetupKept { step: 'welcome' | 'review'; p: Profile; boxes: Record<UnsureNumber, Box>; answered: Answered; hours?: number; hasPower?: boolean; hasHr?: boolean; found: AthleteNumbers | null; hints: HistoryHints | null }

let over = false;
/** Each thing by its name, so that nothing else the page holds can come along. */
export function keepSetup(s: SetupKept | null): void {
  if (over) return;
  if (!s) { try { sessionStorage.removeItem(KEY); } catch { /* nothing was kept */ } return; }
  const { step, p, boxes, answered, hours, hasPower, hasHr, found, hints } = s;
  try { sessionStorage.setItem(KEY, JSON.stringify({ step, p, boxes, answered, hours, hasPower, hasHr, found, hints })); } catch { /* typed again after a reload, as before */ }
}
export function keptSetup(): SetupKept | null {
  over = false;
  try { const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as SetupKept | null; return s?.p && s.boxes && s.answered ? s : null; } catch { return null; }
}
/** Set-up is over: nothing of it is kept, and nothing more is until it opens again. */
export function dropSetup(): void {
  over = true;
  try { sessionStorage.removeItem(KEY); } catch { /* nothing was kept */ }
}
