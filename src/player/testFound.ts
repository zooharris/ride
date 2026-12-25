import type { Workout } from '../engine/types';
import { lthrResult } from './lthrTest';
import { stcResult } from './stcTest';
import { rampResult, twentyMinResult, type RampContext, type TestResult } from './tests';
import type { TimelineStep } from './timeline';
import type { Recording } from './types';

type Kind = NonNullable<Workout['test']>;
type Reader = (rec: Recording, timeline: TimelineStep[], weightKg?: number, ctx?: RampContext) => TestResult;
/** Every kind of test, and what reads it: a new kind does not compile until it is here. */
const READ: Record<Kind, Reader> = {
  ramp: rampResult,
  '20min': twentyMinResult,
  lthr: lthrResult,
  stc: (rec, tl) => (rec.stc ? stcResult(rec, tl) : { kind: 'stc' }),
};

/**
 * What a test's recording found, whatever the test (24 Dec 2026). The one place a result from the ride player is made, so
 * that a ride on the simulated trainer is marked as one on every kind of test: the 20-minute test's result used not to
 * say so, and its numbers became the rider's without a question.
 */
export function testFound(kind: Kind, rec: Recording, timeline: TimelineStep[], weightKg?: number, ctx?: RampContext): TestResult {
  const found = READ[kind](rec, timeline, weightKg, ctx);
  return rec.simulated ? { ...found, simulated: true } : found;
}
