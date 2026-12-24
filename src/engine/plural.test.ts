import { describe, expect, it } from 'vitest';
import { plural } from './plural';
import { fmtValue, type MeasureDef } from './measures';

describe('a number with its noun', () => {
  it('is singular for exactly one', () => {
    expect([0, 1, 2].map((n) => plural(n, 'ride'))).toEqual(['0 rides', '1 ride', '2 rides']);
    expect([0, 1, 2].map((n) => plural(n, 'activity', 'activities'))).toEqual(['0 activities', '1 activity', '2 activities']);
  });
  it('a measure counted in rides, days or steps says one of them in the singular', () => {
    const of = (unit: string, digits = 0) => (v: number) => fmtValue({ id: 'x', unit, digits } as MeasureDef, v);
    expect([0, 1, 2].map(of('rides'))).toEqual(['0 rides', '1 ride', '2 rides']);
    expect([of('days')(1), of('steps')(1), of('sessions')(1), of('bpm')(1), of('%')(1)]).toEqual(['1 day', '1 step', '1 session', '1 bpm', '1%']);
  });
});
