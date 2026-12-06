/**
 * One source for each measure (6 Dec, board 267). Two devices that send the same measure (two heart rate straps, a
 * power meter and a trainer) are never mixed: readings for a measure are taken only from the device in use. That is
 * the rider's choice when it is sending; before a choice, or while the chosen one is silent, the first added that is
 * sending. When the device in use goes silent, the next takes over; when the chosen one returns, it takes back over.
 * Each change is reported, and what each device provided, and when, is kept for the ride's list of devices.
 */
export type Measure = 'hr' | 'power' | 'cadence' | 'speed' | 'radar';
export const MEASURE_WORDS: Record<Measure, string> = { hr: 'heart rate', power: 'power', cadence: 'cadence', speed: 'speed', radar: 'radar' };
export const MEASURES: Measure[] = ['hr', 'power', 'cadence', 'speed', 'radar'];

export interface SourceChange { m: Measure; from?: string; to: string; at: number; back: boolean }
export interface SourceUse { id: string; m: Measure; first: number; last: number }

export class Sources {
  private seen = new Map<string, Map<Measure, number>>();
  private active = new Map<Measure, string>();
  private uses = new Map<string, SourceUse>();
  private gone = new Map<Measure, string>();
  changes: SourceChange[] = [];

  /** `silentMs`: how long a device in use may be silent before the next takes over. */
  constructor(private silentMs: number) {}

  /** A device sending a measure at time `t`; true when its reading is the one to take. `chosen`: the rider's choice for
   *  this measure, if any; `order`: device ids in the order they were added. */
  offer(id: string, m: Measure, t: number, chosen: string | undefined, order: string[]): boolean {
    let per = this.seen.get(id);
    if (!per) this.seen.set(id, (per = new Map()));
    per.set(m, t);
    const alive = (x: string | undefined) => { const at = x ? this.seen.get(x)?.get(m) : undefined; return at != null && t - at <= this.silentMs; };
    const cur = this.active.get(m);
    let next = cur;
    if (chosen && alive(chosen)) next = chosen;
    else if (!cur || !alive(cur)) {
      const rank = (x: string) => { const i = order.indexOf(x); return i < 0 ? order.length : i; };
      const sending = [...this.seen.keys()].filter((x) => alive(x)).sort((a, b) => rank(a) - rank(b));
      next = sending[0];
    }
    if (next && next !== cur) {
      this.active.set(m, next);
      const was = cur ?? this.gone.get(m);
      this.gone.delete(m);
      if (was && was !== next) this.changes.push({ m, from: was, to: next, at: t, back: next === chosen });
    }
    if (this.active.get(m) !== id) return false;
    const key = `${id}|${m}`, u = this.uses.get(key);
    if (u) u.last = t; else this.uses.set(key, { id, m, first: t, last: t });
    return true;
  }

  /** The device in use for a measure, if one is sending. */
  now(m: Measure, t: number): string | undefined {
    const id = this.active.get(m), at = id ? this.seen.get(id)?.get(m) : undefined;
    return id && at != null && t - at <= this.silentMs ? id : undefined;
  }

  /** Every device seen sending a measure. */
  senders(m: Measure): string[] { return [...this.seen.entries()].filter(([, per]) => per.has(m)).map(([id]) => id); }

  /** A device gone: it is no longer in use for anything. */
  lost(id: string): void { for (const [m, x] of [...this.active]) if (x === id) { this.active.delete(m); this.gone.set(m, id); } this.seen.delete(id); }

  used(): SourceUse[] { return [...this.uses.values()]; }
}

/** The ride's list of devices (board 267): each device and what it provided; where a measure changed source, when. */
export function devicesUsed(uses: SourceUse[], start: number, names: (id: string) => string, extra: Array<{ id: string; what: string }>, clock: (secs: number) => string): Array<{ name: string; what: string }> {
  const byM = new Map<Measure, SourceUse[]>();
  for (const u of uses) byM.set(u.m, [...(byM.get(u.m) ?? []), u]);
  const ids: string[] = [];
  for (const u of uses) if (!ids.includes(u.id)) ids.push(u.id);
  for (const e of extra) if (!ids.includes(e.id)) ids.push(e.id);
  return ids.map((id) => {
    const parts = MEASURES.filter((m) => uses.some((u) => u.id === id && u.m === m)).map((m) => {
      const all = byM.get(m)!, mine = all.find((u) => u.id === id)!;
      if (all.length < 2) return MEASURE_WORDS[m];
      const earliest = Math.min(...all.map((u) => u.first)), latest = Math.max(...all.map((u) => u.last));
      const from = mine.first > earliest ? `from ${clock((mine.first - start) / 1000)}` : '';
      const to = mine.last < latest ? `to ${clock((mine.last - start) / 1000)}` : '';
      return [MEASURE_WORDS[m], [from, to].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
    });
    const more = extra.filter((e) => e.id === id).map((e) => e.what);
    return { name: names(id), what: [...parts, ...more].join(', ') };
  }).filter((d) => d.what);
}
