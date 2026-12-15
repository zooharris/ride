import { describe, expect, it } from 'vitest';
import { CAMERA_SETTINGS } from '../sources/camera';
import { DEVICES_WAYS_IN, chooserGroups, watchLine, MENU_OPENS_ON, bestName, cameraRows, cameraWord, choiceWord, deviceTabs, fullerName, kindTitle, menuTabs, radarWord, sensorTitles, tabShown } from './devicesLogic';

describe('the swipe-down menu\'s tabs (brief of 14 Dec, 10:50 pm, part 2)', () => {
  it('opens on Screen every time', () => {
    expect(MENU_OPENS_ON).toBe('screen');
    // Whatever was chosen last time, a fresh menu asks for Screen and gets it.
    expect(tabShown(menuTabs({ lights: 2, camera: true }), MENU_OPENS_ON, MENU_OPENS_ON)).toBe('screen');
  });
  it('shows a tab only when there is something to control', () => {
    expect(menuTabs({ lights: 2, camera: true })).toEqual(['screen', 'lights', 'camera']);
    expect(menuTabs({ lights: 1, camera: false })).toEqual(['screen', 'lights']);
    expect(menuTabs({ lights: 0, camera: true })).toEqual(['screen', 'camera']);
  });
  it('has no tab strip at all with no light and no camera', () => {
    expect(menuTabs({ lights: 0, camera: false })).toEqual([]);
  });
  it('falls back to Screen when the tab in view goes (a camera switched off)', () => {
    expect(tabShown(menuTabs({ lights: 1, camera: false }), 'camera', 'screen')).toBe('screen');
    expect(tabShown(menuTabs({ lights: 1, camera: true }), 'camera', 'screen')).toBe('camera');
  });
});

describe('the one Devices screen (part 3)', () => {
  it('has Sensors and Lights always, and Camera only with a camera connected or known', () => {
    expect(deviceTabs({ camera: false })).toEqual(['sensors', 'lights']);
    expect(deviceTabs({ camera: true })).toEqual(['sensors', 'lights', 'camera']);
  });
  it('opens on the tab of the way in: ride Sensors, Each light, All camera settings, and the main Menu\'s two', () => {
    expect(DEVICES_WAYS_IN).toEqual({ rideSensors: 'sensors', eachLight: 'lights', cameraSettings: 'camera', menuSensors: 'sensors', menuLights: 'lights' });
    const tabs = deviceTabs({ camera: true });
    for (const t of Object.values(DEVICES_WAYS_IN)) expect(tabShown(tabs, t, 'sensors')).toBe(t);
    // A camera forgotten: All camera settings can no longer be reached, and the screen opens on Sensors.
    expect(tabShown(deviceTabs({ camera: false }), DEVICES_WAYS_IN.cameraSettings, 'sensors')).toBe('sensors');
  });
  it('reads a radar in words, and a camera as Ready or Recording', () => {
    expect([radarWord(0), radarWord(1), radarWord(2)]).toEqual(['Clear', '1 car', '2 cars']);
    expect([cameraWord(false), cameraWord(true)]).toEqual(['Ready', 'Recording']);
  });
  it('titles a sensor by its kind only where the kind is clear and no other shares it', () => {
    expect(kindTitle(['power', 'cadence'])).toBe('Power meter');
    expect(kindTitle(['hr'])).toBe('Heart rate');
    expect(kindTitle(['radar', 'light'])).toBeUndefined();
    expect(kindTitle(['light', 'camera'])).toBeUndefined();
    const t = sensorTitles([
      { id: 'p', title: 'Crank meter', kinds: ['power', 'cadence'] },
      { id: 'h1', title: 'Chest strap', kinds: ['hr'] },
      { id: 'h2', title: 'Arm band', kinds: ['hr'] },
      { id: 'r', title: 'TailRadar 900', kinds: ['radar', 'light'] },
      { id: 'n', title: 'My own name', label: 'My own name', kinds: ['power'] },
    ]);
    expect(t).toEqual({ p: 'Power meter', h1: 'Chest strap', h2: 'Arm band', r: 'TailRadar 900', n: 'My own name' });
  });
  it('titles a lone heart-rate device "Heart rate", and the watch by its name beside another', () => {
    expect(sensorTitles([{ id: 'b', title: 'Arm band', kinds: ['hr'] }])).toEqual({ b: 'Heart rate' });
    expect(sensorTitles([{ id: 'w', title: 'Apple Watch', kinds: ['hr'] }])).toEqual({ w: 'Heart rate' });
    expect(sensorTitles([{ id: 'b', title: 'Arm band', kinds: ['hr'] }, { id: 'w', title: 'Apple Watch', kinds: ['hr'] }])).toEqual({ b: 'Arm band', w: 'Apple Watch' });
    expect(sensorTitles([{ id: 'w', title: 'Apple Watch', kinds: ['hr'] }, { id: 'b', title: 'Arm band', label: 'Blue band', kinds: ['hr'] }])).toEqual({ w: 'Heart rate', b: 'Blue band' });
  });
  it('says what the watch gives, in use or standing by, and its battery only when known', () => {
    expect(watchLine({ inUse: false })).toBe('Heart rate · standing by');
    expect(watchLine({ inUse: true })).toBe('Heart rate · in use');
    expect(watchLine({ inUse: false, battery: 60 })).toBe('Heart rate · standing by · battery 60%');
  });
  it('shows a chooser for a measure only while more than one device giving it is connected now', () => {
    const senders: Record<string, string[]> = { hr: ['strap', 'watch', 'old'], power: ['crank', 'pedals'], cadence: ['crank'] };
    const on = (ids: string[]) => (id: string) => ids.includes(id);
    const g = (ids: string[]) => chooserGroups(['hr', 'power', 'cadence'], (m) => senders[m] ?? [], on(ids));
    // Two heart-rate devices connected, the third known but away: a chooser for heart rate with only the two.
    expect(g(['strap', 'watch', 'crank'])).toEqual([{ m: 'hr', ids: ['strap', 'watch'] }]);
    // One connected for each measure (the others known only): no chooser at all.
    expect(g(['strap', 'crank'])).toEqual([]);
    expect(g([])).toEqual([]);
    // Any measure, not only heart rate.
    expect(g(['crank', 'pedals', 'strap'])).toEqual([{ m: 'power', ids: ['crank', 'pedals'] }]);
    expect(g(['crank', 'pedals', 'strap', 'old'])).toEqual([{ m: 'hr', ids: ['strap', 'old'] }, { m: 'power', ids: ['crank', 'pedals'] }]);
  });
  it('lays out a camera\'s settings as drawn: captions over rows of choices, switches two to a row, one left over full width', () => {
    const rows = cameraRows(CAMERA_SETTINGS.filter((s) => !s.pushed));
    const shape = rows.map((r) => (r.kind === 'caption' ? `[${r.text}]` : r.kind === 'choice' ? `${r.setting.choices.length} choices` : r.settings.map((s) => s.short ?? s.name).join(' + ')));
    expect(shape).toEqual(['[Recording]', '3 choices', '[Video quality]', '4 choices', 'Stabilize + Audio', 'Incident recording', '[Shown on the video]', 'GPS + My speed', 'Date and time']);
    const mode = CAMERA_SETTINGS.find((s) => s.key === 'mode')!, quality = CAMERA_SETTINGS.find((s) => s.key === 'quality')!;
    expect(mode.choices.map(choiceWord)).toEqual(['Off', 'Continuous', 'On radar']);
    expect(quality.choices.map(choiceWord)).toEqual(['4K 30', '1440p 30', '1080p 30', '1080p 60']);
    // Help keeps the full name.
    expect(mode.choices[2].name).toBe('On radar activity');
  });
  it('shows only what a camera offers', () => {
    const some = CAMERA_SETTINGS.filter((s) => s.key === 'audio' || s.key === 'gps');
    expect(cameraRows(some).map((r) => r.kind)).toEqual(['switches', 'caption', 'switches']);
  });
});

describe('full unit names (part 4)', () => {
  it('replaces a name cut short with the whole name the unit reports once connected', () => {
    expect(fullerName('RearVue8', 'RearVue 820')).toBe('RearVue 820');
    expect(fullerName('TailRadar9', 'TailRadar 900 rear')).toBe('TailRadar 900 rear');
    expect(fullerName('', 'Chest strap')).toBe('Chest strap');
    expect(fullerName(undefined, 'Chest strap')).toBe('Chest strap');
  });
  it('leaves a known name alone when the one reported is not the same name made whole', () => {
    expect(fullerName('Chest strap', 'Chest strap')).toBeUndefined();
    expect(fullerName('TailRadar 900', 'TailRadar9')).toBeUndefined();
    expect(fullerName('Crank meter', 'Something else entirely')).toBeUndefined();
    expect(fullerName('Crank meter', '')).toBeUndefined();
  });
  it('shows the fuller of the announced and the remembered name in Add a device', () => {
    expect(bestName('TailRadar9', 'TailRadar 900 rear')).toBe('TailRadar 900 rear');
    expect(bestName('TailRadar 900 rear', 'TailRadar9')).toBe('TailRadar 900 rear');
    expect(bestName('Crank meter', undefined)).toBe('Crank meter');
    expect(bestName('Other', 'Remembered')).toBe('Remembered');
  });
});
