/**
 * Cockpit's Watch page on the phone (corrections of 10 Dec, item 6; board 19), shown only when Cockpit's watch app is
 * installed. At the top, a picture of the watch: the chosen page exactly as the watch draws it, with sample numbers,
 * drawn by the watch app's own views built into the iPhone app (src/watch/preview.ts), in the watch's look. Tap a field
 * on it to select it; the card below names it, and Change opens the field chooser. Under the picture, a strip of small
 * watches, one per page in the order the crown turns through them, the last adding a page. Move, Hide (or Show) and
 * Delete act on the page selected. Watch look at the foot. A field chosen here or by press-and-hold on the watch
 * changes the same list (src/watch/pages.ts).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { FAMILIES, field, type Family } from '../engine/fields';
import { hub } from '../hub';
import { native } from '../sources/native';
import { WATCH_FIELDS, WATCH_KINDS, WATCH_KIND_ORDER, WATCH_PAGES, type WatchPage, type WatchPageKind } from '../watch/pages';
import { SAMPLE_MAP, placeCard, placeOfPixel, previewFrame } from '../watch/preview';
import { WATCH_LOOK_CHOICES, type WatchLookChoice } from '../watch/look';
import { BackButton } from './bits';

const useHub = () => { const [, redraw] = useState(0); useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []); };

const SHORT: Record<Family, string> = { 'Power': 'Power', 'Heart rate': 'Heart', 'Speed': 'Speed', 'Cadence': 'Cadence', 'Distance and time': 'Time', 'Climbing': 'Climb', 'Laps': 'Laps', 'Workout': 'Workout', 'Route': 'Route', 'Weather': 'Weather', 'Radar': 'Radar', 'Other': 'Other' };

/** The picture's size in the watch's own points (a 46 mm watch's screen, to the boards' 396 by 484 proportions). */
const PIC_W = 198, PIC_H = 242;

/** The picture of the watch, drawn by the watch app's own views. Tap a field to select it. */
function WatchPicture({ page, pages, selected, onPick }: { page: WatchPage; pages: WatchPage[]; selected: number; onPick: (place: number) => void }) {
  const [img, setImg] = useState<{ key: string; png: string; hits: string } | undefined>();
  const hitCanvas = useRef<HTMLCanvasElement | null>(null);
  const s = hub.settings;
  const key = JSON.stringify([page.id, selected, pages, s.watchLook, s.theme, s.units, s.ftp, s.maxHr, s.lthr, s.weightKg]);
  useEffect(() => {
    if (!native?.watchPicture) return;
    let gone = false;
    const frame = previewFrame({ pages, selectedId: page.id, settings: s, now: Date.now() });
    native.watchPicture({ frame: JSON.stringify(frame), page: page.id, selected: WATCH_KINDS[page.kind].fields ? selected : undefined, width: PIC_W, height: PIC_H, scale: 3, ...SAMPLE_MAP })
      .then((r) => { if (!gone) setImg({ key, png: r.png, hits: r.hits }); })
      .catch(() => undefined);
    return () => { gone = true; };
  }, [key]);
  // The tap map, read into a canvas so a tap can be looked up by its pixel.
  useEffect(() => {
    if (!img?.hits) return;
    const im = new Image();
    im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d')?.drawImage(im, 0, 0); hitCanvas.current = c; };
    im.src = `data:image/png;base64,${img.hits}`;
  }, [img?.hits]);
  const tap = (e: MouseEvent) => {
    const c = hitCanvas.current, el = e.currentTarget as HTMLElement;
    if (!c) return;
    const b = el.getBoundingClientRect();
    const x = Math.floor(((e.clientX - b.left) / b.width) * c.width), y = Math.floor(((e.clientY - b.top) / b.height) * c.height);
    const d = c.getContext('2d')?.getImageData(x, y, 1, 1).data;
    const place = d ? placeOfPixel(d[0], d[1], d[2]) : undefined;
    if (place != null) onPick(place);
  };
  return (
    <div class="wp2-watch" aria-label={`Picture of the watch: ${WATCH_KINDS[page.kind].name}`}>
      <i class="wp2-crown" aria-hidden="true" /><i class="wp2-side" aria-hidden="true" />
      <div class="wp2-screen" onClick={tap}>
        {img ? <img src={`data:image/png;base64,${img.png}`} alt="" draggable={false} />
          : native?.watchPicture ? null
          // In a web browser there is no watch app to draw the page: its fields are named in their places instead.
          : <div class="wp2-stand">{page.fields.length ? page.fields.map((f, i) => <button class={i === selected ? 'on' : ''} onClick={(e) => { e.stopPropagation(); onPick(i); }}>{field(f).short ?? field(f).label}</button>) : <b>{WATCH_KINDS[page.kind].name}</b>}</div>}
      </div>
    </div>
  );
}

/** A page's small picture in the strip. */
function PageIcon({ kind }: { kind: WatchPageKind }) {
  const n = WATCH_KINDS[kind].fields;
  if (n) {
    const rows = kind === 'key' ? [1, 2] : kind === 'four' ? [2, 2] : kind === 'two' ? [1, 1] : [1];
    return <span class="wp2-blocks">{rows.map((c) => <span>{Array.from({ length: c }, () => <i />)}</span>)}</span>;
  }
  if (kind === 'turn') return <svg aria-hidden="true" width="30" height="26" viewBox="0 0 150 130"><path d="M40 124 V66 a22 22 0 0 1 22 -22 H112" fill="none" stroke="var(--go)" stroke-width="24" stroke-linecap="round" /><path d="M92 14 L126 44 L92 74" fill="none" stroke="var(--go)" stroke-width="24" stroke-linecap="round" stroke-linejoin="round" /></svg>;
  if (kind === 'map') return <svg aria-hidden="true" width="32" height="36" viewBox="0 0 24 26"><path d="M4 24 L10 14 L20 10 L22 2" fill="none" stroke="var(--go)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" /></svg>;
  if (kind === 'music') return <svg aria-hidden="true" width="24" height="26" viewBox="0 0 18 20"><path d="M3 2 L16 10 L3 18 Z" fill="var(--mute)" /></svg>;
  return <svg aria-hidden="true" width="30" height="30" viewBox="0 0 30 30"><circle cx="15" cy="15" r="11" fill="none" stroke="var(--go)" stroke-width="4" stroke-dasharray="50 20" /></svg>;
}

export function WatchPages({ back }: { back: () => void }) {
  useHub();
  const pages = hub.watchPages();
  const [selId, setSelId] = useState(pages[0]?.id);
  const [place, setPlace] = useState(0);
  const [moving, setMoving] = useState(false);
  const [sheet, setSheet] = useState<'none' | 'delete' | 'look' | 'add'>('none');
  const [choosing, setChoosing] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const n = Math.max(0, pages.findIndex((p) => p.id === selId));
  const page = pages[n];
  const profile = hub.settings.profiles.find((p) => p.id === hub.settings.profileId);
  // The selected page stays in view in the strip, with its neighbors beside it while it moves.
  useLayoutEffect(() => { strip.current?.querySelector('.wp2-item.on')?.scrollIntoView?.({ block: 'nearest', inline: 'center' }); }, [selId, n]);
  if (!page) return null;
  const k = WATCH_KINDS[page.kind];
  const pl = Math.min(place, Math.max(0, k.fields - 1));
  const card = placeCard(page, pl);
  const look = WATCH_LOOK_CHOICES.find((c) => c.id === (hub.settings.watchLook ?? 'follow')) ?? WATCH_LOOK_CHOICES[0];
  const select = (id: string) => { setSelId(id); setPlace(0); };
  if (choosing && card) return <WatchFieldChooser current={page.fields[pl]} pick={(f) => { hub.setWatchField(page.id, pl, f); setChoosing(false); }} close={() => setChoosing(false)} />;
  return (
    <div class="screen still wp2">
      <div class="wp2-head">
        <BackButton onClick={back} />
        <h1>Watch</h1>
        <span class="wp2-prof">{(profile?.name || 'Road').toUpperCase()}</span>
      </div>
      <div class="wp2-pic"><WatchPicture page={page} pages={pages} selected={pl} onPick={setPlace} /></div>
      <p class="wp2-sample">Sample numbers{k.fields ? ' · tap a field to change it' : ''}</p>
      <div class={`wp2-strip${moving ? ' moving' : ''}`} ref={strip}>
        {pages.map((p, i) => (
          <button class={`wp2-item${p.id === page.id ? ' on' : ''}${p.hidden ? ' hidden' : ''}`} onClick={() => { if (!moving) select(p.id); }} aria-label={`Page ${i + 1}, ${WATCH_KINDS[p.kind].name}${p.hidden ? ', hidden' : ''}`}>
            <span class="wp2-mini"><PageIcon kind={p.kind} /></span>
            <b>{WATCH_KINDS[p.kind].name}</b>
            <small>{p.id === page.id ? `PAGE ${i + 1}` : p.hidden ? 'HIDDEN' : ''}</small>
          </button>
        ))}
        {!moving && pages.length < WATCH_PAGES.maxPages ? (
          <button class="wp2-item" onClick={() => setSheet('add')} aria-label="Add a page">
            <span class="wp2-mini"><span class="wp2-plus">+</span></span><b>Add</b><small />
          </button>
        ) : null}
      </div>
      {moving ? (
        <div class="wp2-acts">
          <button disabled={n === 0} onClick={() => hub.moveWatchPage(page.id, -1)}>‹ EARLIER</button>
          <button disabled={n === pages.length - 1} onClick={() => hub.moveWatchPage(page.id, 1)}>LATER ›</button>
          <button class="go" onClick={() => setMoving(false)}>DONE</button>
        </div>
      ) : (
        <>
          <div class="wp2-card">
            {card ? (
              <><div><small>{card.where.toUpperCase()}</small><b>{card.what}</b></div><button class="go" onClick={() => setChoosing(true)}>CHANGE</button></>
            ) : (
              <div><small>{k.name.toUpperCase()}</small><span class="wp2-hint">{k.hint}</span></div>
            )}
          </div>
          <div class="wp2-acts">
            <button onClick={() => setMoving(true)} disabled={pages.length < 2}>MOVE</button>
            <button onClick={() => hub.hideWatchPage(page.id, !page.hidden)}>{page.hidden ? 'SHOW' : 'HIDE'}</button>
            <button onClick={() => setSheet('delete')}>DELETE</button>
          </div>
        </>
      )}
      <button class="wp2-look" onClick={() => setSheet('look')}><small>WATCH LOOK</small><span>{look.name}<svg aria-hidden="true" width="12" height="20" viewBox="0 0 12 20"><path d="M2 2 L10 10 L2 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" /></svg></span></button>
      {sheet === 'look' ? (
        <div class="sheet-back" onClick={() => setSheet('none')}><div class="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Watch look">
          <h2>Watch look</h2>
          <div class="src-choice">{WATCH_LOOK_CHOICES.map((c) => (
            <button class={`src-row${c.id === look.id ? ' on' : ''}`} onClick={() => { hub.update({ watchLook: c.id as WatchLookChoice }); setSheet('none'); }}>
              <span class="src-name"><b>{c.name}</b><small>{c.hint}</small></span><span class="src-state">{c.id === look.id ? '✓' : ''}</span>
            </button>
          ))}</div>
        </div></div>
      ) : null}
      {sheet === 'add' ? (
        <div class="sheet-back" onClick={() => setSheet('none')}><div class="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Add a page">
          <h2>Add a watch page</h2>
          <div class="ap-grid">{WATCH_KIND_ORDER.map((kind) => (
            <button class="ap-card" onClick={() => { hub.addWatchPage(kind); setSheet('none'); const all = hub.watchPages(); select(all[all.length - 1].id); }} aria-label={`${WATCH_KINDS[kind].name}: ${WATCH_KINDS[kind].hint}`}>
              <span class="wp2-mini"><PageIcon kind={kind} /></span><b>{WATCH_KINDS[kind].name}</b>
            </button>
          ))}</div>
        </div></div>
      ) : null}
      {sheet === 'delete' ? (
        <div class="sheet-back" onClick={() => setSheet('none')}><div class="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Delete the page">
          <h2>Delete “{k.name}”?</h2><p>The page is removed from this profile's watch pages. Hiding it keeps it here, off your rides.</p>
          <button class="btn danger-fill" onClick={() => { const next = pages[n + 1] ?? pages[n - 1]; hub.removeWatchPage(page.id); if (next) select(next.id); setSheet('none'); }}>Delete it</button>
          {page.hidden ? null : <button class="btn" onClick={() => { hub.hideWatchPage(page.id, true); setSheet('none'); }}>Hide it on rides instead</button>}
          <button class="btn" onClick={() => setSheet('none')}>Keep it</button>
        </div></div>
      ) : null}
    </div>
  );
}

/** Cockpit's field chooser (board 196), with the fields a watch can show. */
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
