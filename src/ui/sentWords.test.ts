import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../library/workouts';
import { shapedForSend } from '../library/breathSend';
import { rideLadders, ridePowerZones, topOf, zoneTable } from '../engine/zones';
import { rideVersion } from '../engine/ranges';
import { renderIntervalsText, stepTargets } from '../engine/workout';
import { DEFAULT_PROFILE } from '../data/db';
import type { Profile, WorkoutStep } from '../engine/types';
import { lengthWords, sentGroups } from './sentWords';

/** What is sent to the devices, said in words (fault 50), and an upper limit that is the zone table's own (fault 52): 24 Dec 2026. */
const p = { ...DEFAULT_PROFILE, ftp: 230, lthr: 175, maxHr: 192 } as Profile;
const rides = LIBRARY.filter((w) => w.kind === 'ride' && !w.trainerOnly);

describe('what is sent to your devices, in words', () => {
  it('says each length in words', () => {
    expect(lengthWords(300)).toBe('5 minutes');
    expect(lengthWords(90)).toBe('1 minute 30 seconds');
    expect(lengthWords(3600)).toBe('1 hour');
    expect(lengthWords(4201)).toBe('1 hour 10 minutes 1 second');
  });
  it('is true of the text that is sent, for every ride in the Library: the same steps, the same ranges, no code', () => {
    let seen = 0;
    for (const w of rides) for (const basis of w.bases) for (const where of ['trainer', 'outdoor'] as const) {
      const x = shapedForSend(w, basis, p, {} as never, where);
      const groups = sentGroups(x.workout, x.targets, rideLadders(p));
      const sent = renderIntervalsText(x.workout, x.targets, rideLadders(p)).split('\n').filter((l) => l.startsWith('- '));
      const said = groups.flatMap((g) => g.steps);
      expect(said.length, w.name).toBe(sent.length);
      said.forEach((s, i) => {
        const [, lo, hi] = [...sent[i].matchAll(/(\d+)-(\d+)%/g)].pop() ?? [];
        expect(s.target, `${w.name}: ${sent[i]}`).toMatch(hi ? new RegExp(`(${lo}–|up to )${hi}% of`) : /no target/);
        expect(`${s.time} ${s.target}`).not.toMatch(/\b\d+m\b|LTHR|freeride|\b10–/);
        seen++;
      });
    }
    expect(seen).toBeGreaterThan(1000);
  });
});

describe('an easy step\'s upper limit is the top of zone 1', () => {
  it('in watts and in beats, at every FTP and threshold from 100 to 400 and 120 to 200', () => {
    const easy = { kind: 'step', seconds: 600, intensity: 0.5, intensityHigh: 0.55, noFloor: true } as unknown as WorkoutStep;
    expect(stepTargets(easy, p).watts).toBe(`up to ${zoneTable(p, 'power')[0].high}`);
    expect(zoneTable(p, 'power')[0].high).toBe(126);
    for (let ftp = 100; ftp <= 400; ftp++) {
      const w = rideVersion({ id: `t${ftp}`, name: 't', kind: 'ride', source: 'library', bases: ['power'], blocks: [easy] } as never, 'trainer', ftp);
      expect((w.blocks[0] as WorkoutStep).watts![1]).toBe(topOf(ridePowerZones(p)[0], ftp));
    }
    for (let lthr = 120; lthr <= 200; lthr++) {
      const q = { ...p, lthr, maxHr: 230 };
      expect(stepTargets(easy, q).bpm).toBe(`up to ${zoneTable(q, 'hr')[0].high}`);
    }
  });
});
