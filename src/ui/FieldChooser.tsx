/**
 * The sheet that opens when a field is pressed and held, on a ride or while setting up a page. Pick a group, then the
 * measure, then how it looks. Every choice takes effect at once, behind the sheet.
 */
import { useState } from 'preact/hooks';
import { FAMILIES, HAS_FINISH, LOOK_NAMES, field, fieldsIn, looksFor, type Family, type Look } from '../engine/fields';
import { hub } from '../hub';
import type { Block, Finish, Page } from '../settings';
import { BackButton, GroupIcon } from './bits';

const FINISHES: Array<[Finish | undefined, string]> = [[undefined, 'App'], ['flat', 'Flat'], ['glow', 'Glow'], ['depth', 'Depth']];
const HINT: Record<Family, string> = { 'Power': 'Now, averages, lap, weighted, zone', 'Heart rate': 'Now, averages, lap, zone', 'Speed': 'Now, average, lap, maximum', 'Cadence': 'Now, average, lap, maximum', 'Distance and time': 'Distance, ride time, clock', 'Climbing': 'Gradient, climbed, height', 'Laps': 'Every lap measure', 'Workout': 'This step\'s average and time left', 'Route': 'Distance left, next turn, the climb ahead', 'Weather': 'Wind as you feel it, rain coming, temperature', 'Radar': 'Seconds to the nearest vehicle, how many behind', 'Other': 'Calories, heading' };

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
  return (
    <div class="sheet-back" onClick={close}>
      <div class="sheet chooser" onClick={(e) => e.stopPropagation()}>
        <div class="grab" />
        {!group ? (
          <>
            <div class="ch-head"><div><div class="cap"><span>Change this field</span></div><h2>{f.id === 'none' ? 'Choose a field' : `Now showing ${f.label}`}</h2></div><button class="btn small go" onClick={close}>Done</button></div>
            {hub.settings.recent.length ? (<><div class="cap"><span>Recent</span></div><div class="chips">{hub.settings.recent.map((id) => <button class={`chip${id === f.id ? ' on' : ''}`} onClick={() => pick(id)}>{field(id).label}</button>)}</div></>) : null}
            <div class="cap"><span>Groups</span></div>
            <div class="groups">{FAMILIES.map((fam) => <button class={`group${f.id !== 'none' && fam === f.family ? ' on' : ''}`} onClick={() => setGroup(fam)}><GroupIcon family={fam} size={26} /><span><b>{fam}</b><small>{HINT[fam]}</small></span></button>)}</div>
          </>
        ) : (
          <>
            <div class="ch-head"><div class="ch-title"><BackButton onClick={() => setGroup(undefined)} label="Back to the groups" /><GroupIcon family={group} size={22} /><h2>{group}</h2></div><button class="btn small go" onClick={close}>Done</button></div>
            <div class="measures">{fieldsIn(group).map((x) => <button class={x.id === f.id ? 'on' : ''} onClick={() => pick(x.id)}><span>{x.family === group ? x.label : `${x.short ?? x.label}`}</span>{x.id === f.id ? <span>✓</span> : null}</button>)}</div>
            {/* Only the looks that fit a place this size are offered, and a finish only for a look that has one. */}
            {f.id !== 'none' && fits.length > 1 ? (<><div class="cap"><span>Look</span></div><div class="chips">{fits.map((k: Look) => <button class={`chip${look === k ? ' on' : ''}`} onClick={() => set({ look: k })}>{LOOK_NAMES[k]}</button>)}</div></>) : null}
            {HAS_FINISH.includes(look) ? (<><div class="cap"><span>Finish</span></div><div class="seg">{FINISHES.map(([v, name]) => <button class={block.finish === v ? 'on' : ''} onClick={() => set({ finish: v })}>{name}</button>)}</div></>) : null}
          </>
        )}
      </div>
    </div>
  );
}
