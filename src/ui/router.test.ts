import { describe, expect, it } from 'vitest';
import { afterSetup, launchHash } from './router';

/** 24 Dec 2026: a link to a Help page or a workout opened Today whenever Antogo loaded fresh. */
describe('the page a launch opens', () => {
  it('in a browser, an address opens its own page', () => {
    expect(launchHash('#/help/library-ramp', false)).toBe('#/help/library-ramp');
    expect(launchHash('#/workout/lib-ramp?from=library', false)).toBe('#/workout/lib-ramp?from=library');
    expect(launchHash('', false)).toBe('');
  });
  it('an installed app opens on Today, whatever was showing when it closed', () => {
    expect(launchHash('#/help/library-ramp', true)).toBe('#/today');
    expect(launchHash('', true)).toBe('');
  });
  it('setup comes first, and ends on the page that was asked for', () => {
    expect(afterSetup('#/workout/lib-ramp')).toBe('/workout/lib-ramp');
    expect(afterSetup('')).toBe('/today');
    expect(afterSetup('#/')).toBe('/today');
  });
});
