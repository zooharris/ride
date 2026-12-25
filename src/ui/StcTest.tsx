/**
 * The STC test before it is ridden (Build 1, Stage 3): why, what it gives, its steps with the wattage set for this rider,
 * and, when it can’t be ridden yet, the plain reason. No length is ever shown for an effort: it is ridden until the
 * rider can’t.
 */
import { useEffect, useState } from 'preact/hooks';
import type { Profile } from '../engine/types';
import { clock } from '../engine/workout';
import { COOL, COOL_S, EFFORT_LEAST_S, EFFORT_MOST_S, SECOND_LEAST_S, easyWatts, EASY_SHARE, EFFORT_SHARE, effortWatts, RAMP_FRESH_DAYS, WARM, WARM_S, type StcSetup } from '../player/stcTest';
import { REST_S } from '../engine/stc';
import { powerZone, ridePowerZones } from '../engine/zones';
import { ZONE_VAR } from './Profile';
import { getSetting } from '../data/db';
import { SIM_KEY } from '../player/hub';
import { fmtDate } from './derived';
import { addDays } from '../engine/load';
import type { StcGate } from './stcService';

export const UNTIL = 'until you can’t';
const five = (s: number) => Math.round(s / 300) * 5;
/** The whole test's length in minutes: its fixed parts, with the shortest and the longest efforts it can be worked out from. */
export const STC_MINUTES = `${five(WARM_S + EFFORT_LEAST_S + REST_S + SECOND_LEAST_S + COOL_S)} to ${five(WARM_S + 2 * EFFORT_MOST_S + REST_S + COOL_S)}`;
const day = (d?: string) => (d ? fmtDate(d, { month: 'long', day: 'numeric' }) : '');

/** Whether practice with a simulated trainer is on, on this device. */
export function useSimulated(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => { void getSetting<boolean>(SIM_KEY, false).then(setOn); }, []);
  return on;
}

/** Why the test can’t be ridden yet, in words, and the way on. */
export function gateWords(g: Extract<StcGate, { ok: false }>): { head: string; text: string; ramp: boolean } {
  switch (g.why) {
    case 'today': return { head: 'Your ramp test is done', text: `You rode it today, and this test can be ridden from tomorrow. Ride it on a day when your legs are fresh, within ${RAMP_FRESH_DAYS} days of the ramp test${g.date ? `: by ${day(addDays(g.date, RAMP_FRESH_DAYS))}` : ''}.`, ramp: false };
    case 'practice': return { head: 'Ride a ramp test first', text: `The ramp test of ${day(g.date)} was a practice ride on the simulated trainer, so this test cannot be set from it. Ride a ramp test on your own trainer, then this one on a later day, within ${RAMP_FRESH_DAYS} days.`, ramp: true };
    case 'tomorrow': return { head: 'Once a day is enough', text: 'You rode an STC test today. Ride it again on another day, when your legs are fresh.', ramp: false };
    case 'old': return { head: 'Ride a ramp test first', text: `This test is set from a ramp test ridden in Antogo in the last ${RAMP_FRESH_DAYS} days. Yours was on ${day(g.date)}. Ride another, then this one on a later day.`, ramp: true };
    case 'lost': return { head: 'Ride a ramp test first', text: `The recording of your ramp test of ${day(g.date)} is not on this device, and this test is worked out with it. Ride another, then this one on a later day.`, ramp: true };
    case 'new-ramp': return { head: 'Ride a new ramp test first', text: `The wattage set from your ramp test of ${day(g.date)} could not be measured from. A new ramp test sets it afresh.`, ramp: true };
    default: return { head: 'Ride a ramp test first', text: `This test is set from a ramp test ridden in Antogo in the last ${RAMP_FRESH_DAYS} days, on an earlier day. Ride one, then this one on a later day.`, ramp: true };
  }
}
export function StcBlocked({ gate }: { gate: Extract<StcGate, { ok: false }> }) {
  const w = gateWords(gate);
  return (
    <div class="panel stc-gate">
      <b>{w.head}</b>
      <p class="small muted" style="margin:4px 0 0">{w.text}</p>
      {w.ramp && <a class="btn primary" style="margin-top:10px" href="#/workout/lib-ramp">Ramp Test</a>}
    </div>
  );
}

export function StcAbout() {
  return (
    <div class="panel stc-about">
      <div>
        <h3>Why this test</h3>
        <p>A ramp test shows your hardest minute. It can’t show how long you can hold a hard effort, or how quickly you recover from one. This test measures both. Your trainer will hold one set power, and you ride until you can’t. After exactly 3 minutes of easy riding, the trainer holds the same power again, and you ride until you can’t.</p>
      </div>
      <div>
        <h3>What it gives you</h3>
        <ul><li>Your FTP, verified</li><li>Your STC: the work you can do above FTP</li><li>Your recovery between hard efforts</li></ul>
      </div>
      <div>
        <h3>Before you start</h3>
        <p>Use the same trainer and power meter as in your ramp test, and calibrate it first.</p>
      </div>
    </div>
  );
}

/** The five steps. With a ramp test to set them from, in watts; without one, as shares of the FTP it will give. */
export function StcSteps({ setup, profile, compact }: { setup?: StcSetup; profile: Profile; compact?: boolean }) {
  const zones = ridePowerZones(setup ? { ...profile, ftp: setup.rampFtp } : profile);
  const range = ([lo, hi]: [number, number]) => (setup ? `${Math.round(lo * setup.rampFtp)}–${Math.round(hi * setup.rampFtp)} W` : `${Math.round(lo * 100)}–${Math.round(hi * 100)}%`);
  const effort = setup ? `${effortWatts(setup)} W` : `${Math.round(EFFORT_SHARE * 100)}%`;
  const rows: Array<[string, string, string, number, boolean?]> = [
    ['Warm up', clock(WARM_S), range(WARM), WARM[0]],
    ['First effort', UNTIL, effort, setup?.share ?? EFFORT_SHARE, true],
    ['Easy riding', `${REST_S / 60}:00`, setup ? `${easyWatts(setup)} W` : `${Math.round(EASY_SHARE * 100)}%`, EASY_SHARE],
    ['Second effort', UNTIL, effort, setup?.share ?? EFFORT_SHARE, true],
    ['Cool down', clock(COOL_S), range(COOL), COOL[0]],
  ];
  return (
    <>
      <p class="faint small stc-lead" style="margin:4px 0 8px">{setup
        ? <>The trainer holds each wattage. Both efforts are at {Math.round(setup.share * 100)}% of {setup.practice ? 'a made-up rider’s' : 'your'} ramp-test FTP ({setup.rampFtp} W).</>
        : <>The trainer holds each step. The percentages are of the FTP that your ramp test gives.</>}</p>
      <table class={`steps stc-steps${compact ? ' compact' : ''}`}>
        <tbody>{rows.map(([name, time, watts, share, open]) => (
          <tr key={name}><td><span class="z" style={`background:${ZONE_VAR[powerZone(share, zones) - 1]}`} /></td><td>{name}</td><td class="r num">{open ? <b>{time}</b> : time}</td><td class="r num"><b>{watts}</b></td></tr>
        ))}</tbody>
      </table>
      <p class="faint small stc-stop" style="margin:6px 0 0">Press <b>Stop the test</b> when you can’t hold an effort. The easy riding starts at once and lasts exactly 3 minutes.</p>
    </>
  );
}
