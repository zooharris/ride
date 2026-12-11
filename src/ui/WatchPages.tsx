/**
 * The Apple Watch's pages for the ride profile in use (step two, 10 Dec, item 3a): Menu, Watch, shown only when
 * Cockpit's watch app is installed. Built from the page builder's own parts and patterns (boards 194 to 196, 235):
 * the pages as pictures naming their fields, in riding order; "+ Add a page" with the ready-made pages; a page opened
 * to choose its fields (the field chooser's groups and rows), Move (its neighbors shown while it moves), Hide and Delete.
 * A field chosen here or by press-and-hold on the watch changes the same list (src/watch/pages.ts).
 */
import { useEffect, useState } from 'preact/hooks';
import { FAMILIES, field, type Family } from '../engine/fields';
import { tinyLabel } from './Tile';
import { hub } from '../hub';
import { WATCH_FIELDS, WATCH_KINDS, WATCH_KIND_ORDER, WATCH_PAGES, type WatchPage } from '../watch/pages';
import { BackButton, Header } from './bits';

const useHub = () => { const [, redraw] = useState(0); useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []); };

const SHORT: Record<Family, string> = { 'Power': 'Power', 'Heart rate': 'Heart', 'Speed': 'Speed', 'Cadence': 'Cadence', 'Distance and time': 'Time', 'Climbing': 'Climb', 'Laps': 'Laps', 'Workout': 'Workout', 'Route': 'Route', 'Weather': 'Weather', 'Radar': 'Radar', 'Other': 'Other' };

/** A watch page's picture: its fields named in their places, or what the page is. */
function WatchThumb({ p }: { p: WatchPage }) {
  const rows = p.kind === 'key' ? [[p.fields[0]], [p.fields[1], p.fields[2]]] : p.kind === 'four' ? [[p.fields[0], p.fields[1]], [p.fields[2], p.fields[3]]] : p.kind === 'two' ? [[p.fields[0]], [p.fields[1]]] : p.kind === 'one' ? [[p.fields[0]]] : [];
  return (
    <div class="nthumb watch" aria-hidden="true">
      {rows.length ? rows.map((r) => <div style={{ flex: '1 1 0' }}>{r.map((id) => <i>{tinyLabel(id)}</i>)}</div>) : <div style={{ flex: '1 1 0' }}><i class="v">{WATCH_KINDS[p.kind].name}</i></div>}
    </div>
  );
}

export function WatchPages({ back }: { back: () => void }) {
  useHub();
  const [open, setOpen] = useState<string | undefined>();
  const [adding, setAdding] = useState(false);
  const pages = hub.watchPages();
  const profile = hub.settings.profiles.find((p) => p.id === hub.settings.profileId);
  if (adding) return <AddWatchPage back={() => setAdding(false)} />;
  if (open && pages.some((p) => p.id === open)) return <WatchPageEdit id={open} back={() => setOpen(undefined)} />;
  return (
    <div class="screen still pg-screen">
      <Header title={`${profile?.name || 'Road'} · watch pages`} onBack={back} />
      <div class="pg-grid">
        {pages.map((p, n) => (
          <button class={`pg-card${p.hidden ? ' hidden' : ''}`} onClick={() => setOpen(p.id)} aria-label={`Page ${n + 1}, ${WATCH_KINDS[p.kind].name}`}>
            <WatchThumb p={p} />
            <b>{n + 1} · {WATCH_KINDS[p.kind].name}</b>{p.hidden ? <small>Hidden on rides</small> : p.kind === 'workout' ? <small>While a workout runs</small> : p.kind === 'turn' ? <small>On a route</small> : p.kind === 'music' ? <small>Swipe left on the watch</small> : null}
          </button>
        ))}
      </div>
      <button class="btn big go pg-add" disabled={pages.length >= WATCH_PAGES.maxPages} onClick={() => setAdding(true)}>+ Add a page</button>
      {pages.length >= WATCH_PAGES.maxPages ? <p class="mute">The watch holds eight pages. Delete one to add another.</p> : <p class="mute">The watch turns these pages with the Digital Crown. Press and hold a field on the watch to change it there too.</p>}
    </div>
  );
}

function AddWatchPage({ back }: { back: () => void }) {
  const add = (k: WatchPage['kind']) => { hub.addWatchPage(k); back(); };
  return (
    <div class="screen still">
      <Header title="Add a watch page" onBack={back} />
      <div class="ap-grid">
        {WATCH_KIND_ORDER.map((k) => (
          <button class="ap-card" onClick={() => add(k)} aria-label={`${WATCH_KINDS[k].name}: ${WATCH_KINDS[k].hint}`}>
            <div class="ap-pic">{Array.from({ length: Math.max(1, Math.ceil(WATCH_KINDS[k].fields / 2)) }, (_, r) => <div style={{ flex: '1 1 0' }}>{Array.from({ length: WATCH_KINDS[k].fields ? Math.min(2, WATCH_KINDS[k].fields - r * 2) : 1 }, () => <i class={WATCH_KINDS[k].fields ? '' : k === 'map' ? 'm' : 'c'} />)}</div>)}</div>
            <b>{WATCH_KINDS[k].name}</b>
          </button>
        ))}
      </div>
      <p class="mute">Tap one and it is added to this ride profile's watch pages. Every field on it can be changed afterward.</p>
    </div>
  );
}

function WatchPageEdit({ id, back }: { id: string; back: () => void }) {
  useHub();
  const pages = hub.watchPages();
  const n = pages.findIndex((p) => p.id === id);
  const page = pages[n];
  const [choosing, setChoosing] = useState<number | undefined>();
  const [sheet, setSheet] = useState<'none' | 'move' | 'delete'>('none');
  if (!page) return null;
  const k = WATCH_KINDS[page.kind];
  return (
    <div class="screen still editing2">
      <Header title={`${n + 1} · ${k.name}`} onBack={back} right={<button class="btn small go" onClick={back}>Done</button>} />
      {page.hidden ? <button class="ep-hidden" onClick={() => hub.hideWatchPage(id, false)}>Hidden on rides · tap to show it again</button> : null}
      <p class="mute">{k.hint}.</p>
      {page.fields.length ? (
        <div class="src-choice">
          {page.fields.map((f, i) => (
            <button class="src-row" onClick={() => setChoosing(i)}>
              <span class="src-name"><b>{field(f).label}</b></span>
              <span class="src-state">{page.kind === 'key' && i === 0 ? 'large' : `place ${i + 1}`} ›</span>
            </button>
          ))}
        </div>
      ) : null}
      <div class="grow" />
      <div class="ep-acts">
        <button onClick={() => setSheet('move')}>Move</button>
        <button onClick={() => hub.hideWatchPage(id, !page.hidden)}>{page.hidden ? 'Show' : 'Hide'}</button>
        <button class="danger" onClick={() => setSheet('delete')}>Delete</button>
      </div>
      {choosing != null ? <WatchFieldChooser current={page.fields[choosing]} pick={(f) => { hub.setWatchField(id, choosing, f); setChoosing(undefined); }} close={() => setChoosing(undefined)} /> : null}
      {sheet === 'move' ? (
        <div class="sheet-back" onClick={() => setSheet('none')}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <h2>Move “{k.name}”</h2><p>It is page {n + 1} of {pages.length} on the watch.</p>
          {/* The pages either side stay in view while it moves (Todd, 2 Dec). */}
          <div class="src-choice">{pages.map((p, i) => <div class={`src-row${p.id === id ? ' on' : ''}`}><span class="src-name"><b>{i + 1} · {WATCH_KINDS[p.kind].name}</b></span></div>)}</div>
          <div class="pair"><button class="btn big" disabled={n === 0} onClick={() => hub.moveWatchPage(id, -1)}>‹ Earlier</button><button class="btn big" disabled={n === pages.length - 1} onClick={() => hub.moveWatchPage(id, 1)}>Later ›</button></div>
          <button class="btn" onClick={() => setSheet('none')}>Done</button>
        </div></div>
      ) : null}
      {sheet === 'delete' ? (
        <div class="sheet-back" onClick={() => setSheet('none')}><div class="sheet" onClick={(e) => e.stopPropagation()}>
          <h2>Delete “{k.name}”?</h2><p>The page is removed from this profile's watch pages. Hiding it keeps it here, off your rides.</p>
          <button class="btn danger-fill" onClick={() => { hub.removeWatchPage(id); back(); }}>Delete it</button>
          {page.hidden ? null : <button class="btn" onClick={() => { hub.hideWatchPage(id, true); setSheet('none'); }}>Hide it on rides instead</button>}
          <button class="btn" onClick={() => setSheet('none')}>Keep it</button>
        </div></div>
      ) : null}
    </div>
  );
}

/** The field chooser (board 196), with the fields a watch can show. */
function WatchFieldChooser({ current, pick, close }: { current: string; pick: (id: string) => void; close: () => void }) {
  const f = field(current);
  const [group, setGroup] = useState<Family>(f.family);
  const list = WATCH_FIELDS.filter((x) => x.family === group || x.also?.includes(group));
  return (
    <div class="fc-screen" role="dialog" aria-label="Choose a field">
      <div class="header"><BackButton onClick={close} label="Back" /><h1>{`Replace ${f.label}`}</h1></div>
      <div class="fc-groups">{FAMILIES.filter((fam) => WATCH_FIELDS.some((x) => x.family === fam)).map((fam) => <button class={`fc-group${fam === group ? ' on' : ''}`} onClick={() => setGroup(fam)}>{SHORT[fam]}</button>)}</div>
      <div class="fc-measures">{list.map((x) => <button class={`fc-measure${x.id === f.id ? ' on' : ''}`} onClick={() => pick(x.id)}><span>{x.family === group ? x.label : `${x.short ?? x.label}`}</span>{x.id === f.id ? <b aria-hidden="true">✓</b> : null}</button>)}</div>
    </div>
  );
}
