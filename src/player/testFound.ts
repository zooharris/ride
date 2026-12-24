import type { Workout } from '../engine/types';
import { stcResult } from './stcTest';
import { rampResult, twentyMinResult, type RampContext, type TestResult } from './tests';
import type { TimelineStep } from './timeline';
import type { Recording } from './types';

/**
 * What a test's recording found, whatever the test (24 Dec 2026). The one place a result from the ride player is made, so
 * that a ride on the simulated trainer is marked as one on every kind of test: the 20-minute test's result used not to
 * say so, and its numbers became the rider's without a question.
 */
export function testFound(kind: NonNullable<Workout['test']>, rec: Recording, timeline: TimelineStep[], weightKg?: number, ctx?: RampContext): TestResult {
  const found = kind === 'stc' && rec.stc ? stcResult(rec, timeline) : kind === 'ramp' ? rampResult(rec, timeline, weightKg, ctx) : twentyMinResult(rec, timeline);
  return rec.simulated ? { ...found, simulated: true } : found;
}
