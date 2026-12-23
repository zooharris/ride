/**
 * What the three lists (Routes, Workouts, Activities) share: the heading with "Add a file", search, the sort and filter
 * chips, a row that slides left to show its red delete (asking once before it deletes), and a line saying what came of
 * a file just added.
 */
import type { ComponentChildren } from 'preact';
import { THRESHOLDS } from '../engine/thresholds';
import { useEffect, useRef, useState } from 'preact/hooks';
import { hub } from '../hub';
import { BackButton } from './bits';

export function ListHead({ title, back, add, accept }: { title: string; back: () => void; /** Called with each file chosen. */ add?: (files: File[]) => void; accept?: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div class="list-head">
      <BackButton onClick={back} />
      <h1>{title}</h1>
      {add ? <button class="add-file" onClick={() => input.current?.click()}><b>+</b> Add a file</button> : null}
      {add ? <input ref={input} type="file" multiple accept={accept} style={{ display: 'none' }} onChange={(e) => { const el = e.target as HTMLInputElement; const files = [...(el.files ?? [])]; el.value = ''; if (files.length) add(files); }} /> : null}
    </div>
  );
}

/** Bring each chosen file in, one after another. */
export const bringFiles = async (files: File[]) => { for (const f of files) await hub.bring(f.name, new Uint8Array(await f.arrayBuffer())); };

export function SearchBox({ value, set, hint = 'Search' }: { value: string; set: (v: string) => void; hint?: string }) {
  return (
    <label class="search">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
      <input type="search" placeholder={hint} value={value} onInput={(e) => set((e.target as HTMLInputElement).value)} />
      {value ? <button aria-label="Clear the search" onClick={() => set('')}>×</button> : null}
    </label>
  );
}

/** The sort chip (tap to change the order) and the filter chips, one chosen at a time. */
export function Chips<S extends string, F extends string>({ sorts, sort, setSort, filters, filter, setFilter }: { sorts?: Array<[S, string]>; sort?: S; setSort?: (s: S) => void; filters: Array<[F, string]>; filter: F; setFilter: (f: F) => void }) {
  const i = sorts && sort ? sorts.findIndex(([k]) => k === sort) : -1;
  return (
    <div class="chips" role="toolbar">
      {sorts && i >= 0 && setSort ? <button class="chip sort" onClick={() => setSort(sorts[(i + 1) % sorts.length][0])} aria-label={`Order: ${sorts[i][1]}. Tap for the next order.`}>{sorts[i][1]} ▾</button> : null}
      {filters.map(([k, label]) => <button class={`chip${filter === k ? ' on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>{label}</button>)}
    </div>
  );
}

/** The width the row slides to show its action. */
const OPEN_PX = 108;

/**
 * A row that slides left under the finger to show one red action. Tapping the action asks once, in a sheet, then acts.
 * With no action, the row does not slide.
 */
const LIST_TAP = { slopPx: THRESHOLDS.listTapSlopPx, settleMs: THRESHOLDS.listSettleMs, afterScrollMs: THRESHOLDS.listAfterScrollMs, mouseAfterTouchMs: THRESHOLDS.listMouseAfterTouchMs } as const;
let lastScrollAt = 0, lastTouchAt = 0;
if (typeof document !== 'undefined') document.addEventListener('scroll', () => { lastScrollAt = Date.now(); }, true);
const scrollerOf = (el: Element): Element | undefined => {
  for (let n: Element | null = el; n; n = n.parentElement) { const o = getComputedStyle(n).overflowY; if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n; }
  return document.scrollingElement ?? undefined;
};

export function SwipeRow({ children, onTap, action }: { children: ComponentChildren; onTap: () => void; action?: { label: string; title: string; text: string; yes: string; act: () => void } }) {
  const [x, setX] = useState(0);
  const [asking, setAsking] = useState(false);
  const drag = useRef<{ x0: number; y0: number; from: number; side?: boolean; moved: boolean; travelled: boolean; at: number; scroller?: Element; top0: number; settling: boolean } | undefined>();
  // 6 Dec: scrolling a list never picks a row. A touch is a tap only if the finger stayed put, the list did not move
  // under it, and the list was not still gliding from a flick when the finger landed (that touch only stops it).
  const start = (cx: number, cy: number, el?: EventTarget | null) => {
    const scroller = el instanceof Element ? scrollerOf(el) : undefined;
    drag.current = { x0: cx, y0: cy, from: x, moved: false, travelled: false, at: Date.now(), scroller, top0: scroller?.scrollTop ?? 0, settling: Date.now() - lastScrollAt < LIST_TAP.settleMs };
  };
  const move = (cx: number, cy: number, e?: Event) => {
    const d = drag.current;
    if (!d) return;
    const dx = cx - d.x0, dy = cy - d.y0;
    if (Math.hypot(dx, dy) > LIST_TAP.slopPx) d.travelled = true;
    if (!action) return;
    if (d.side == null && Math.abs(dx) + Math.abs(dy) > 8) d.side = Math.abs(dx) > Math.abs(dy);
    if (!d.side) return;
    d.moved = true;
    e?.preventDefault();
    setX(Math.max(-OPEN_PX - 30, Math.min(0, d.from + dx)));
  };
  const end = (cx?: number, cy?: number) => {
    const d = drag.current; drag.current = undefined;
    if (!d) return;
    if (cx != null && cy != null && Math.hypot(cx - d.x0, cy - d.y0) > LIST_TAP.slopPx) d.travelled = true;
    if (d.moved) { setX(x < -OPEN_PX / 2 ? -OPEN_PX : 0); return; }
    if (x !== 0) { setX(0); return; }
    const scrolled = d.scroller ? Math.abs(d.scroller.scrollTop - d.top0) > 2 : false;
    if (d.travelled || scrolled || d.settling || Date.now() - lastScrollAt < LIST_TAP.afterScrollMs) return;
    onTap();
  };
  return (
    <div class={`swipe-row${x !== 0 ? ' slid' : ''}`}>
      {action ? <button class="swipe-act" style={{ width: `${OPEN_PX}px` }} tabIndex={x === 0 ? -1 : 0} onClick={() => setAsking(true)}>
        <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>{action.label}</button> : null}
      <div class="swipe-face" style={{ transform: `translateX(${x}px)`, transition: drag.current ? 'none' : 'transform .2s' }} role="button" tabIndex={0}
        onTouchStart={(e) => { lastTouchAt = Date.now(); start(e.touches[0].clientX, e.touches[0].clientY, e.target); }} onTouchMove={(e) => move(e.touches[0].clientX, e.touches[0].clientY, e)} onTouchEnd={(e) => { lastTouchAt = Date.now(); const t = e.changedTouches[0]; end(t?.clientX, t?.clientY); }} onTouchCancel={() => { drag.current = undefined; if (x !== 0) setX(0); }}
        onMouseDown={(e) => { if (Date.now() - lastTouchAt > LIST_TAP.mouseAfterTouchMs) start(e.clientX, e.clientY, e.target); }} onMouseMove={(e) => { if (drag.current) move(e.clientX, e.clientY); }} onMouseUp={(e) => end(e.clientX, e.clientY)} onMouseLeave={() => { if (drag.current?.moved) end(); else drag.current = undefined; }}
        onKeyDown={(e) => { if (e.key === 'Enter') onTap(); if (e.key === 'Delete' && action) setAsking(true); }}>
        {children}
      </div>
      {asking && action ? (
        <div class="sheet-back" onClick={() => { setAsking(false); setX(0); }}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <h2>{action.title}</h2>
          <p>{action.text}</p>
          <button class="btn danger-fill" onClick={() => { setAsking(false); setX(0); action.act(); }}>{action.yes}</button>
          <button class="btn" onClick={() => { setAsking(false); setX(0); }}>Keep it</button>
        </div></div>
      ) : null}
    </div>
  );
}

/** What came of the last file added to this list: added, added with a note, or why it could not be. Fades after a while. */
export function BroughtLine({ kinds }: { kinds: Array<'route' | 'workout' | 'ride' | 'unknown'> }) {
  const b = hub.brought;
  const [, redraw] = useState(0);
  useEffect(() => { if (!b) return; const t = window.setTimeout(() => redraw((n) => n + 1), 12000); return () => window.clearTimeout(t); }, [b?.at]);
  if (!b || !kinds.includes(b.kind) || Date.now() - b.at > 12000) return null;
  if (b.fault) return <div class="note warn">{b.fault}</div>;
  const what = b.folder ? `${b.name} from the “routes” folder inside your Antogo folder ${b.folder === 1 ? 'was' : 'were'} added.` : `“${b.name}” was added.`;
  return <div class="note">{what}{b.notes?.length ? ` ${b.notes.join(' ')}` : ''}</div>;
}

/** When something was added, as a row's line says it: "Added today", "Added Monday", "Added Nov 28". */
export const addedWords = (ms: number) => `Added ${whenWords(ms).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase())}`;

/** Plain words for when something was added or ridden: "Today", "Yesterday", "Mon", "28 Nov". */
export function whenWords(ms: number): string {
  const d = new Date(ms), now = new Date(), day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 864e5);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString('en-US', { weekday: 'long' });
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}
