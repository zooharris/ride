import { LIBRARY } from '../../library/workouts';
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SHOTS, SHOT_LOOKS, SHOT_VERSIONS, shotFile } from './Shot';
import { ARTICLES, articleFor, OLD_NAMES, TOPICS } from './articles';
import { reference } from './reference';
import { textOf } from './search';
import { FORM_ZONES } from '../../engine/formZones';
import { latestNews, unseen, WHATS_NEW } from './whatsNew';
import { EASY_TOP, LEAST_WATTS, REAL_CADENCE, REAL_STEP, widthOf } from '../../engine/ranges';
import { PLAN_STC_MOST } from '../../engine/stcRule';
import { GLOSSARY } from '../glossary';
import { points, RANGE_KINDS, wattsAt, SWEET_MIDDLE, EASY_MIDDLE } from './figures';

/**
 * Help holds together (rebuilt as pages 26 Nov 2026): every picture it shows exists for every version; every "?" and
 * every link into Help leads to a page that is there; every page belongs to a topic and leads on only to pages that
 * exist; all of the long detail is reachable from some page; and the pages stay short.
 */
const ROOT = join(__dirname, '..', '..', '..');
const read = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? read(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : []));
const sources = read(join(ROOT, 'src')).map((f) => readFileSync(f, 'utf8'));
const articles = [join(ROOT, 'src/ui/help/articles.tsx'), ...read(join(ROOT, 'src/ui/help/pages'))].map((f) => readFileSync(f, 'utf8')).join('\n');

const findName = (id: string) => LIBRARY.find((w) => w.id === id)!.name;

describe('Help', () => {
  const files = SHOTS.flatMap((n) => SHOT_VERSIONS.flatMap((v) => SHOT_LOOKS.map((l) => shotFile(n, v, l))));
  it('has every picture it shows, for a computer, an iPhone and an iPad, light and dark', () => {
    expect(files.filter((f) => !existsSync(join(ROOT, 'public', 'help', f)))).toEqual([]);
  });
  it('keeps no picture it no longer shows', () => {
    expect(readdirSync(join(ROOT, 'public', 'help')).filter((f) => f.endsWith('.webp') && !files.includes(f))).toEqual([]);
  });
  it('shows only pictures that are on its list, and uses every picture on the list', () => {
    const used = new Set([...articles.matchAll(/(?:shot|name|thumb)[=:] ?["']([a-z-]+)["']/g)].map((m) => m[1]).filter((n) => (SHOTS as readonly string[]).includes(n) || /^[a-z]+(-[a-z]+)+$/.test(n)));
    const shown = [...articles.matchAll(/<Shot name="([a-z-]+)"/g), ...articles.matchAll(/shot="([a-z-]+)"/g), ...articles.matchAll(/thumb: '([a-z-]+)'/g)].map((m) => m[1]);
    expect(shown.filter((n) => !(SHOTS as readonly string[]).includes(n))).toEqual([]);
    expect(SHOTS.filter((n) => !shown.includes(n) && !used.has(n))).toEqual([]);
  });
  it('every "?" on a screen and every link into Help leads to a page that exists', () => {
    const asked = sources.flatMap((s) => [...s.matchAll(/help\?s=([a-z-]+)/g), ...s.matchAll(/\bhelp="([a-z-]+)"/g), ...s.matchAll(/help: '([a-z-]+)'/g), ...s.matchAll(/#\/help\/([a-z][a-z-]+)/g), ...s.matchAll(/<A to="([a-z-]+)"/g)].map((m) => m[1]));
    expect(asked.length).toBeGreaterThan(30);
    const topics = new Set(TOPICS.map((t) => `t-${t.id}`));
    // 'name' and 't-' are from the notes describing the addresses, not addresses themselves.
    expect([...new Set(asked.filter((a) => !articleFor(a) && !topics.has(a) && a !== 'name' && a !== 't-'))]).toEqual([]);
  });
  it('every screen with a title has a "?"', () => {
    const bare = sources.flatMap((s) => [...s.matchAll(/<PageHead(?![^>]*help=)[^>]*>/g)].map((m) => m[0])).filter((t) => !/title="Help"/.test(t));
    expect(bare).toEqual([]);
  });
  it('every page has its own name, a topic or a place on the home page, and leads on only to pages that exist', () => {
    expect(new Set(ARTICLES.map((a) => a.id)).size).toBe(ARTICLES.length);
    const topics = new Set([...TOPICS.map((t) => t.id), 'tools']);
    expect(ARTICLES.filter((a) => !topics.has(a.topic)).map((a) => a.id)).toEqual([]);
    expect(ARTICLES.flatMap((a) => (a.related ?? []).filter((r) => !articleFor(r)).map((r) => `${a.id} -> ${r}`))).toEqual([]);
    // A page that belongs to another is in the same topic, follows it, and stands under a heading in the index.
    expect(ARTICLES.filter((a) => a.parent && !(articleFor(a.parent)?.topic === a.topic && !articleFor(a.parent)?.parent && a.group && ARTICLES.indexOf(a) > ARTICLES.indexOf(articleFor(a.parent)!))).map((a) => a.id)).toEqual([]);
    expect(TOPICS.filter((t) => !ARTICLES.some((a) => a.topic === t.id)).map((t) => t.id)).toEqual([]);
    expect(Object.values(OLD_NAMES).filter((id) => !ARTICLES.some((a) => a.id === id))).toEqual([]);
  });
  it('all of the long detail is behind some page, and each page names detail that exists', () => {
    const named = ARTICLES.map((a) => a.detail).filter((d): d is string => !!d);
    expect(named.filter((d) => !reference().some((r) => r.id === d))).toEqual([]);
    expect(reference().map((r) => r.id).filter((id) => !named.includes(id))).toEqual([]);
  });
  it('pages stay short: an article is read at a glance, with the rest folded away', () => {
    const words = ARTICLES.map((a) => ({ id: a.id, n: textOf(a.body()).split(/\s+/).filter(Boolean).length }));
    // A lesson teaches, and has a length of its own (lessons/lessons.test.ts).
    const lessons = new Set(ARTICLES.filter((a) => a.lesson).map((a) => a.id));
    // What's new grows with each version, and is a list by nature.
    expect(words.filter((w) => w.n > 340 && w.id !== 'new' && !lessons.has(w.id))).toEqual([]);
  });
});

describe('Help says what the app does (24 Dec 2026)', () => {
  const pages = ARTICLES.filter((a) => a.id !== 'new').map((a) => ({ id: a.id, text: `${a.title} ${a.summary} ${textOf(a.body())}`.replace(/ +/g, ' ') }));
  const of = (id: string) => pages.find((p) => p.id === id)!.text;
  const saying = (re: RegExp) => pages.filter((p) => re.test(p.text)).map((p) => p.id);
  it('uses one name for each thing', () => {
    expect(saying(/\b(neutral|overreaching|unevenness|neuromuscular|limiters?|contra)\b/i)).toEqual([]);
    for (const name of FORM_ZONES.map((z) => z.name)) for (const id of ['progress-fitness', 'numbers-form', 'effective-load']) expect(of(id), id).toContain(name);
  });
  it('in a browser, says that a backup holds the Garmin key, on every page that speaks of it', () => {
    for (const id of ['garmin-key', 'settings-backup', 'export-garmin']) { expect(of(id), id).toMatch(/browser/); expect(of(id), id).toMatch(/Back up everything|includes your Garmin key/); }
    expect(saying(/never in a backup|Garmin key is not in it/)).toEqual([]);
  });
  it('gives one rule for heart-rate drift: ten minutes of warm-up, then half an hour', () => {
    for (const id of ['numbers-drift', 'export-differences', 'activities-part']) { expect(of(id), id).toMatch(/first ten minutes/i); expect(of(id), id).toMatch(/half an hour/); }
  });
  it('says what a plan does about tests, and what a practice ride counts for', () => {
    expect(saying(/never schedules the tests for you/)).toEqual([]);
    expect(of('plan-no-ftp')).toContain('No plan ever schedules the STC test'); expect(of('taking-the-tests')).toContain('A plan never schedules the STC test');
    expect(of('riding-practice')).toContain('Practice ride');
    // The planner's rule (engine/known, numbersToFind; engine/planner): which test, and for whom.
    for (const id of ['plan-no-ftp', 'taking-the-tests']) expect(of(id), id).toMatch(/recent hard ride shows that your (FTP|number) is still right/);
    expect(of('taking-the-tests')).toContain('a threshold heart-rate test if you ride by heart rate alone');
    // A practice result can be used, after a question: Help never says that it cannot (24 Dec 2026).
    expect(saying(/practice (ride|test) never sets|simulated trainer never sets/i)).toEqual([]);
    expect(saying(/effort ends when[^.]*cadence/)).toEqual([]);
    expect(of('today-readiness')).toContain('Too early to say');
  });
  it('states the widths of the ranges, easy riding and the STC limit as the code has them', () => {
    const most = `${Math.round(PLAN_STC_MOST * 100)}%`, easy = `${Math.round(EASY_TOP * 100)}%`;
    for (const id of ['plan-stc-limit', 'stc-demand', 'stc', 'numbers-stc-demand']) expect(of(id), id).toContain(most);
    expect(GLOSSARY.stcDemand.long).toContain(most);
    // The rule reads the version the day is ridden in (engine/stcRule), and Help says so (25 Dec 2026: it said "on the trainer").
    expect(of('plan-stc-limit')).toContain('On a day you ride outdoors it uses the ranges for the road, and otherwise the ranges for the trainer.');
    for (const id of ['library-ranges', 'library-easy', 'zones']) expect(of(id), id).toContain(easy);
    for (const k of RANGE_KINDS) {
      expect(points(k.kind, k.seconds, 'trainer') / 100, k.name).toBeCloseTo(widthOf(k.kind, k.seconds, 'trainer'), 6);
      expect(of('library-ranges')).toContain(`${k.name} ${points(k.kind, k.seconds, 'trainer')} points ${points(k.kind, k.seconds, 'outdoor')} points`);
    }
    // The six points of the explanation of a point, “from 88% to 94%”, are the sweet spot's own.
    expect(widthOf('sweetspot', 600, 'trainer')).toBeCloseTo(0.06, 6);
    expect([wattsAt(SWEET_MIDDLE, 'trainer'), wattsAt(SWEET_MIDDLE, 'outdoor'), wattsAt(EASY_MIDDLE, 'trainer')]).toEqual(['220 to 235 W', '215 to 240 W', 'up to 137 W']);
    expect(of('library-ranges')).toMatch(new RegExp(`${LEAST_WATTS.trainer} watts on the trainer or ${LEAST_WATTS.outdoor} watts on the road`));
    expect(of('library-steps')).toContain(`${Math.round(REAL_STEP * 100)} points of FTP`); expect(of('library-steps')).toContain(`${REAL_CADENCE} turns`);
  });
  it('gives no target as one number, no allowance around one, and no advice to size a ride', () => {
    expect(saying(/within 3%|±|adjusted for outdoors|outdoor version|gives its targets as zones|lower the power of the efforts|lower targets/i)).toEqual([]);
    for (const id of ['plan-stc-limit', 'calendar-change', 'library-saved', 'coach-day', 'changing-check', 'library-stc-result']) expect(of(id), id).toMatch(/STC/);
  });
  it('gives each page about targets and the STC limit a picture on its card', () => {
    for (const id of ['library-ranges', 'library-easy', 'library-steps', 'outdoors-versions', 'sending-version', 'plan-stc-limit']) expect(articleFor(id)?.thumb, id).toBeTruthy();
  });
  it('cells do not open with a bare “It is”, “It holds”, “This is” or “These are” in place of what the row is about', () => {
    const cells = readFileSync(join(ROOT, 'src/ui/help/pages/training.tsx'), 'utf8') + readFileSync(join(ROOT, 'src/ui/help/pages/after.tsx'), 'utf8') + readFileSync(join(ROOT, 'src/ui/help/pages/rest.tsx'), 'utf8') + readFileSync(join(ROOT, 'src/ui/help/pages/riding.tsx'), 'utf8');
    expect([...cells.matchAll(/, ['`]((?:It|They) (?:is|are|has|have|holds?|shows?|sets?|gives?|names?|lists?|keeps?|goes|go)|This (?:is|has|shows|sets)|These (?:are|have)|Here are) [^'`]{0,40}/g)].map((m) => m[0])).toEqual([]);
  });
  it('says what the app does: the counts on its home, the player on an iPhone, the names in the Library, rest days (faults 56 to 57, 24 Dec 2026)', () => {
    const home = readFileSync(join(ROOT, 'src/ui/screens/Help.tsx'), 'utf8');
    expect(home).toContain('{mainPages(t.id).length} {mainPages(t.id).length === 1 ? \'page\' : \'pages\'}');
    expect(of('riding-screen')).toMatch(/On an iPhone, the next step is on the Workout page/);
    expect(saying(/\bteal\b/i)).toEqual([]);
    expect(saying(/20-Minute FTP Test/)).toEqual([]);
    expect(of('library-20min')).toContain(findName('lib-20min'));
    expect(saying(/a rest day or two/)).toEqual([]);
  });
});

describe("What's new", () => {
  it('lists the newest first, each with its own id', () => {
    expect(new Set(WHATS_NEW.map((e) => e.id)).size).toBe(WHATS_NEW.length);
    expect([...WHATS_NEW].sort((a, b) => b.id.localeCompare(a.id))).toEqual(WHATS_NEW);
  });
  it('shows a rider what they have not seen: all since their last, or the newest when that is unknown', () => {
    expect(unseen(latestNews().id)).toEqual([]);
    expect(unseen(WHATS_NEW[1].id)).toEqual([WHATS_NEW[0]]);
    expect(unseen(null)).toEqual([WHATS_NEW[0]]);
    expect(unseen('a-version-long-gone')).toEqual([WHATS_NEW[0]]);
  });
});
