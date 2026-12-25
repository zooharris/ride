import type { Basis, Profile, WorkoutBlock, WorkoutStep } from '../engine/types';
import { cadenceBeside, formatDuration, guideWatts, LET_GO, stepBreath, stepShare, stepTargets, stepZone } from '../engine/workout';
import { breathProvisional, breathTargetWords, breathZones, ridePowerZones } from '../engine/zones';
import { ZONE_VAR } from './Profile';
import { stepName } from '../player/timeline';
import { knownFtp, targetsAvailable } from '../engine/known';

/** The steps of a ride as shown (engine/ranges rideVersion) with their targets in watts and in bpm, every one a range, with equal weight (10 Nov 2026 evening: which one the Garmin gets is chosen when it is sent); a set shows as a heading over the steps it repeats, with a line down their left to show where it ends. */
/**
 * Step 5 (11 Nov 2026): a breathing column beside watts and heart rate, at equal weight, when the rider has breathing
 * zones and the ride works by breathing (any ride that works by heart rate); shares of the second threshold first.
 */
export function StepsTable({ blocks, profile, breath = true, explained }: { /** The page has already said which numbers are not known: not said a second time. */ explained?: boolean; blocks: WorkoutBlock[]; basis?: Basis; profile: Profile; breath?: boolean }) {
  // Steps in fixed watts (a ramp with no FTP known): watts are shown, and no percentage, zone or heart rate, which would each need an FTP.
  const plain = blocks.some((b) => b.kind === 'step' && b.fixedWatts != null);
  const showBreath = breath && !plain && !!breathZones(profile);
  // A number the rider doesn't know yet has no column: no target is built on a stand-in (13 Nov 2026).
  const have = plain ? { watts: true, bpm: false } : targetsAvailable(profile);
  const cols = 4 + (have.watts ? 1 : 0) + (have.bpm ? 1 : 0) + (showBreath ? 1 : 0);
  const rows: Array<{ step: WorkoutStep; set?: string; inSet?: boolean; setLabel?: string }> = [];
  for (const b of blocks) {
    if (b.kind === 'step') rows.push({ step: b });
    else {
      // A set run once is just its steps; a set run more than once has its heading.
      b.steps.forEach((st, j) => rows.push({ step: st, set: j === 0 && b.times > 1 ? `${b.label ?? 'Set'} × ${b.times}` : undefined, inSet: b.times > 1, setLabel: b.label ?? (b.times > 1 ? 'Set' : undefined) }));
    }
  }
  const ladder = ridePowerZones(profile);
  // What the table does show depends on what is known: with one number missing, the other's column is there (24 Dec 2026: the
  // line said "each step shows its zone and its percentage" over a table of watts).
  const missing = [!have.watts && 'FTP', !have.bpm && 'threshold heart rate'].filter(Boolean);
  const without = [!have.watts && 'no watts', !have.bpm && 'no beats per minute'].filter(Boolean).join(' and ');
  // Said once under the table's heading, where it is true of a step in it (24 Dec 2026).
  const short = have.bpm && rows.some(({ step }) => step.noBpm);
  return (
    <>
    {short && <p class="faint small steps-short">A step under three minutes has no target in beats per minute, because heart rate takes longer than that to respond. Ride it {have.watts ? 'by its watts, or by feel' : 'by feel'}.</p>}
    {missing.length > 0 && !explained && !plain && <p class="faint small steps-missing">Your {missing.join(' and ')} {missing.length > 1 ? 'are' : 'is'} not known yet, so there are {without} here{missing.length > 1 ? ': each step shows its zone' : ''}. A test finds {missing.length > 1 ? 'each number' : 'it'}, and the targets then appear.</p>}
    <table class={`steps${have.watts || have.bpm ? '' : ' shares-only'}`}>
      <tr><td /><td class="faint small">Step</td><td class="r faint small">Time</td>{!plain && <td class="r faint small share-col">{have.watts ? '% of FTP' : 'Zone'}</td>}{have.watts && <td class="r faint small">Watts</td>}{have.bpm && <td class="r faint small">Heart rate<span class="u-head"> (bpm)</span></td>}{showBreath && <td class="r faint small" title={breathProvisional(profile) ? 'Provisional: your first breathing threshold is not yet known.' : 'Ventilation, as a share of your second breathing threshold and in liters a minute.'}>Breathing{breathProvisional(profile) ? ' (provisional)' : ''}</td>}</tr>
      {rows.map(({ step, set, inSet, setLabel }, i) => {
        const t = stepTargets(step, profile);
        const z = stepZone(step, ladder);
        const share = stepShare(step, knownFtp(profile));
        return (
          <>
            {set && <tr key={`s${i}`}><td colSpan={cols} class="set">{set}</td></tr>}
            <tr key={i} class={inSet ? 'in-set' : undefined}>
              <td><span class="z" style={`background:${ZONE_VAR[plain ? 0 : z - 1]}`} /></td>
              <td>{stepName(step, z, setLabel)}{cadenceBeside(stepName(step, z, setLabel), step.cadence) ? <> <span class="faint" style="white-space:nowrap">· {step.cadence} rpm</span></> : null}</td>
              <td class="r muted">{formatDuration(step.seconds)}</td>
              {!plain && <td class="r num muted share-col">{have.watts ? share : step.allOut ? 'all out' : step.letGo ? 'no target' : `zone ${z}`}</td>}
              {step.allOut || step.letGo ? (have.watts || have.bpm ? <td class="r" colSpan={(have.watts ? 1 : 0) + (have.bpm ? 1 : 0)}><b>{step.allOut ? 'All out' : LET_GO}</b> <span class="faint small">no target{guideWatts(step, knownFtp(profile)) ? `; about ${guideWatts(step, knownFtp(profile))} if your FTP is right` : ''}</span></td> : null) : <>{have.watts && <td class="r num">{t.watts}<span class="u"> W</span></td>}
              {have.bpm && <td class="r num">{t.bpm ? <>{t.bpm}<span class="u"> bpm</span></> : <span class="faint small">by feel</span>}</td>}</>}
              {showBreath && <td class="r num breath-col">{(() => { const b = stepBreath(step, profile); if (!b) return ''; const [share, litres] = breathTargetWords(b).split(' · '); return <><span>{share}</span><span class="breath-l">{litres}</span></>; })()}</td>}
            </tr>
          </>
        );
      })}
    </table>
    </>
  );
}
