import { describe, expect, it } from 'vitest';
import { FIELDS, field, fieldsIn } from './engine/fields';
import { defaults, switchProfile, withProfiles } from './settings';

describe('profiles', () => {
  it('turns a rider\'s existing pages into a profile called Road', () => {
    const s = withProfiles({ ...defaults(), profiles: [], profileId: '' });
    expect(s.profiles).toHaveLength(1);
    expect(s.profiles[0].name).toBe('Road');
    expect(s.profiles[0].pages).toBe(s.pages);
    expect(s.profileId).toBe(s.profiles[0].id);
  });
  it('keeps the profile in use in step with the pages on screen', () => {
    const a = withProfiles(defaults());
    const changed = withProfiles({ ...a, pages: a.pages.slice(0, 2) });
    expect(changed.profiles[0].pages).toHaveLength(2);
  });
  it('brings a profile\'s pages back exactly as they were left', () => {
    let s = withProfiles(defaults());
    const road = s.profileId;
    s = withProfiles({ ...s, profiles: [...s.profiles, { id: 'climb', name: 'Climbing day', pages: s.pages.slice(0, 1) }] });
    s = switchProfile(s, 'climb');
    expect(s.pages).toHaveLength(1);
    s = withProfiles({ ...s, pages: [{ ...s.pages[0], name: 'Changed' }] });
    s = switchProfile(s, road);
    expect(s.pages.length).toBeGreaterThan(1);
    s = switchProfile(s, 'climb');
    expect(s.pages[0].name).toBe('Changed');
  });
  it('ignores a profile that does not exist', () => {
    const s = withProfiles(defaults());
    expect(switchProfile(s, 'nope').profileId).toBe(s.profileId);
  });
});

describe('the field chooser\'s groups', () => {
  it('lists a lap average and a last-lap average under each of power, heart rate, speed and cadence', () => {
    for (const fam of ['Power', 'Heart rate', 'Speed', 'Cadence'] as const) {
      const shorts = fieldsIn(fam).map((f) => f.short);
      expect(shorts).toContain('Lap average');
      expect(shorts).toContain('Last lap average');
    }
  });
  it('no longer offers GPS accuracy, and every look a field offers has a name', () => {
    expect(FIELDS.some((f) => f.id === 'gpsAcc')).toBe(false);
    expect(field('heading').looks).toContain('compass');
    expect(field('clock').looks).toContain('clock');
    expect(field('grade').looks).toContain('tilt');
    expect(field('p3').looks).toContain('zonedial');
    expect(field('spd').looks).toContain('speedo');
  });
});
