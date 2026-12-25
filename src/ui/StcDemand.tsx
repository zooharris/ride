/**
 * What a Library ride asks of the rider's STC (Build 1, Stage 3): one word on the ride's page, with the figures behind
 * the "i"; in the Library's list only a warning, when the ride would go past the STC. Nothing for a rider without one.
 */
import { useState } from 'preact/hooks';
import type { Profile, Workout } from '../engine/types';
import type { Demand } from '../engine/stc';
import { Explain, Info } from './connect/parts';
import type { Where } from '../engine/ranges';
import { demandOf, demandOn, placedAbove } from './stcService';

const pct = (x: number) => `${Math.round(x * 100)}%`;
/** More efforts than this are summed up, not listed. */
const LISTED = 12;

export function demandFigures(d: Demand): string {
  if (!d.efforts.length) return 'No part of this ride is above your FTP, so it uses none of your STC.';
  if (d.efforts.length === 1) return `Its one effort above FTP uses ${pct(d.efforts[0])} of your STC.`;
  if (d.efforts.length > LISTED) return `It has ${d.efforts.length} efforts above FTP. The first uses ${pct(d.efforts[0])} of your STC, and the most in use is ${pct(d.peak)}, in effort ${d.at}.`;
  return `In use at the end of each effort: ${d.efforts.map(pct).join(', ')}.`;
}

export function StcDemand({ w, profile, placed, day }: { w: Workout; profile: Profile; /** On the calendar, and still to ride. */ placed?: boolean; /** The version its day is ridden in; none for a ride opened from the Library. */ day?: Where }) {
  const [open, setOpen] = useState(false);
  const x = demandOn(w, profile, day);
  if (!x) return null;
  const d = x.d;
  return (
    <div class="stc-demand">
      <span class="small">STC demand{x.on}: <b style={d.over ? 'color:var(--bad)' : undefined}>{d.word}</b></span>
      <Info label="STC demand" open={open} onToggle={() => setOpen(!open)} />
      {open && <Explain title="STC demand">How much of your Supra-Threshold Capacity (STC) this ride uses at its hardest moment, ridden{x.on} at the middle of its targets. {demandFigures(d)}{d.over ? ` Effort ${d.over} asks for more than you have left: you would have to ease off before its end.` : ''} Antogo works it out from your FTP, your STC and your recovery. Nothing here changes the ride.{placed ? placedAbove(w, profile, x.where) : ''}</Explain>}
    </div>
  );
}

/** The Library list's warning, for a ride that would go past the rider's STC. */
export function BeyondTag({ w, profile, line }: { w: Workout; profile?: Profile; line?: boolean }) {
  const d = profile && demandOf(w, profile);
  if (!d?.over) return null;
  const tag = <span class="tag stc-beyond">{d.word}</span>;
  return line ? <span class="stc-beyond-line">{tag}</span> : <> {tag}</>;
}
