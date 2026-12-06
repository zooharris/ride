/**
 * The sheet that opens when a field is pressed and held, on a ride or while setting up a page. Pick a group, then the
 * measure, then how it looks. Every choice takes effect at once, behind the sheet.
 */
import { useState } from 'preact/hooks';
import { FAMILIES, LOOK_NAMES, field, fieldsIn, looksFor, type Family, type Look } from '../engine/fields';
import { hub } from '../hub';
import type { Block, Page } from '../settings';
import { BackButton } from './bits';


/** The groups' short names, to fit four across. */
const SHORT: Record<Family, string> = { 'Power': 'Power', 'Heart rate': 'Heart', 'Speed': 'Speed', 'Cadence': 'Cadence', 'Distance and time': 'Time', 'Climbing': 'Climb', 'Laps': 'Laps', 'Workout': 'Workout', 'Route': 'Route', 'Weather': 'Weather', 'Radar': 'Radar', 'Other': 'Other' };

export function FieldChooser({ pageId, blockId, close }: { pageId: string; blockId: string; close: () => void }) {
  const page = hub.settings.pages.find((p) => p.id === pageId);
  const block = page?.blocks.find((b) => b.id === blockId);
  const [group, setGroup] = useState<Family | undefined>(block?.kind === 'field' && block.field !== 'none' ? field(block.field).family : undefined);
  if (!page || !block || block.kind !== 'field') return null;
  const save = (next: Page) => hub.update({ pages: hub.settings.pages.map((p) => (p.id === pageId ? next : p)) });
  const set = (change: Partial<Block>) => save({ ...page, blocks: page.blocks.map((b) => (b.id === blockId ? { ...b, ...change } : b)) });
  const pick = (id: string) => {
    const f = field(id);
    set({ field: f.id, look: looksFor(f, block.size).includes(block.look ?? 'number') ? block.look : 'number' });
    hub.update({ recent: [f.id, ...hub.settings.recent.filter((r) => r !== f.id)].slice(0, 4) });
  };
  const f = field(block.field);
  const fits = looksFor(f, block.size);
  const look = fits.includes(block.look ?? 'number') ? block.look ?? 'number' : 'number';
  // Board 196: the twelve groups across the top, the group's measures as large rows, and "Show as" below. One tap on a
  // measure picks it and returns; a tap on a look changes it and stays.
  const g = group ?? (f.id !== 'none' ? f.family : 'Power');
  return (
    <div class="fc-screen" role="dialog" aria-label="Choose a field">
      <div class="header"><BackButton onClick={close} label="Back" /><h1>{f.id === 'none' ? 'Choose a field' : `Replace ${f.label}`}</h1></div>
      <div class="fc-groups">{FAMILIES.map((fam) => <button class={`fc-group${fam === g ? ' on' : ''}`} onClick={() => setGroup(fam)}>{SHORT[fam]}</button>)}</div>
      <div class="fc-measures">{fieldsIn(g).map((x) => <button class={`fc-measure${x.id === f.id ? ' on' : ''}`} onClick={() => { pick(x.id); close(); }}><span>{x.family === g ? x.label : `${x.short ?? x.label}`}</span>{x.id === f.id ? <b aria-hidden="true">✓</b> : null}</button>)}</div>
      {f.id !== 'none' && fits.length > 1 ? <div class="fc-looks"><span>Show as</span>{fits.map((k: Look) => <button class={`fc-look${look === k ? ' on' : ''}`} onClick={() => set({ look: k })}>{LOOK_NAMES[k]}</button>)}</div> : null}
      {look === 'tape' && (block.size === 'S' || block.size === 'M') ? <p class="fc-note">{block.size === 'S' ? 'This tile is too small for the tape, so it shows the number alone. A tile half the width or wider shows the tape when it is tall enough, and a full-width tile shows it beside the number.' : 'A tile half the width shows the tape under the number when the tile is tall enough; otherwise the number alone. A full-width tile shows it beside the number.'}</p> : null}
    </div>
  );
}
