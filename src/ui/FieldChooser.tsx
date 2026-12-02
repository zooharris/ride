/**
 * The sheet that opens when a field is pressed and held, on a ride or while setting up a page. Pick a group, then the
 * measure, then how it looks. Every choice takes effect at once, behind the sheet.
 */
import { useState } from 'preact/hooks';
import { FAMILIES, FIELDS, LOOK_NAMES, field, fieldsIn, type Family, type Look } from '../engine/fields';
import { hub } from '../hub';
import { newId, type Block, type Finish, type Page, type Size } from '../settings';
import { GroupIcon } from './bits';

const SIZES: Array<[Size, string]> = [['S', 'Small'], ['M', 'Half'], ['L', 'Wide'], ['XL', 'Hero']];
const BIG: Array<[Size, string]> = [['L', 'A third'], ['XL', 'Half'], ['FULL', 'Most']];
const FINISHES: Array<[Finish | undefined, string]> = [[undefined, 'App'], ['flat', 'Flat'], ['glow', 'Glow'], ['depth', 'Depth']];
const HINT: Record<Family, string> = { 'Power': 'Now, averages, lap, weighted, zone', 'Heart rate': 'Now, averages, lap, zone', 'Speed': 'Now, average, lap, maximum', 'Cadence': 'Now, average, lap, maximum', 'Distance and time': 'Distance, ride time, clock', 'Climbing': 'Gradient, climbed, height', 'Laps': 'Every lap measure', 'Other': 'Calories, heading' };

export function FieldChooser({ pageId, blockId, close, retarget }: { pageId: string; blockId: string; close: () => void; /** Move the chooser to another block (a field just added). */ retarget: (blockId: string) => void }) {
  const page = hub.settings.pages.find((p) => p.id === pageId);
  const block = page?.blocks.find((b) => b.id === blockId);
  const [group, setGroup] = useState<Family | undefined>(block?.kind === 'field' ? field(block.field).family : undefined);
  if (!page || !block) return null;
  const save = (next: Page) => hub.update({ pages: hub.settings.pages.map((p) => (p.id === pageId ? next : p)) });
  const set = (change: Partial<Block>) => save({ ...page, blocks: page.blocks.map((b) => (b.id === blockId ? { ...b, ...change } : b)) });
  const pick = (id: string) => {
    const f = field(id);
    set({ field: f.id, look: f.looks.includes(block.look ?? 'number') ? block.look : 'number' });
    hub.update({ recent: [f.id, ...hub.settings.recent.filter((r) => r !== f.id)].slice(0, 4) });
  };
  const remove = () => { if (page.blocks.length > 1) { save({ ...page, blocks: page.blocks.filter((b) => b.id !== blockId) }); close(); } };
  const addBeside = () => {
    // The new field takes a size that lets it sit beside this one where there is room, and the chooser moves to it.
    const size: Size = block.kind === 'field' && (block.size === 'S' || block.size === 'M') ? block.size : 'M';
    const fresh: Block = { id: newId(), kind: 'field', field: 'spd', look: 'number', size };
    const i = page.blocks.findIndex((b) => b.id === blockId);
    save({ ...page, blocks: [...page.blocks.slice(0, i + 1), fresh, ...page.blocks.slice(i + 1)] });
    setGroup(undefined);
    retarget(fresh.id);
  };
  const f = field(block.field);
  const isField = block.kind === 'field';
  const head = isField ? f.label : block.kind === 'map' ? 'The map' : 'The ride chart';
  const sizes = isField ? SIZES : BIG;
  const foot = (
    <div class="ch-foot">
      <button class="link danger" disabled={page.blocks.length <= 1} onClick={remove}>Remove this {isField ? 'field' : 'block'}</button>
      <button class="link" onClick={addBeside}>Add a field beside it</button>
    </div>
  );
  return (
    <div class="sheet-back" onClick={close}>
      <div class="sheet chooser" onClick={(e) => e.stopPropagation()}>
        <div class="grab" />
        {!isField || !group ? (
          <>
            <div class="ch-head"><div><div class="cap"><span>Change this {isField ? 'field' : 'block'}</span></div><h2>Now showing {head}</h2></div><button class="btn small go" onClick={close}>Done</button></div>
            {isField ? (
              <>
                {hub.settings.recent.length ? (<><div class="cap"><span>Recent</span></div><div class="chips">{hub.settings.recent.map((id) => <button class={`chip${id === f.id ? ' on' : ''}`} onClick={() => pick(id)}>{field(id).label}</button>)}</div></>) : null}
                <div class="cap"><span>Groups</span></div>
                <div class="groups">{FAMILIES.map((fam) => <button class={`group${fam === f.family ? ' on' : ''}`} onClick={() => setGroup(fam)}><GroupIcon family={fam} size={26} /><span><b>{fam}</b><small>{HINT[fam]}</small></span></button>)}</div>
              </>
            ) : null}
          </>
        ) : (
          <>
            <div class="ch-head"><div class="ch-title"><button class="link" onClick={() => setGroup(undefined)}>‹ Groups</button><GroupIcon family={group} size={22} /><h2>{group}</h2></div><button class="btn small go" onClick={close}>Done</button></div>
            <div class="measures">{fieldsIn(group).map((x) => <button class={x.id === f.id ? 'on' : ''} onClick={() => pick(x.id)}><span>{x.family === group ? x.label : `${x.short ?? x.label}`}</span>{x.id === f.id ? <span>✓</span> : null}</button>)}</div>
            <div class="cap"><span>Look</span></div>
            <div class="chips">{f.looks.map((k: Look) => <button class={`chip${(block.look ?? 'number') === k ? ' on' : ''}`} onClick={() => set({ look: k })}>{LOOK_NAMES[k]}</button>)}</div>
          </>
        )}
        {isField && group ? (<><div class="cap"><span>Finish</span></div><div class="seg">{FINISHES.map(([v, name]) => <button class={block.finish === v ? 'on' : ''} onClick={() => set({ finish: v })}>{name}</button>)}</div></>) : null}
        {!isField || group ? (<><div class="cap"><span>Size</span></div><div class="seg">{sizes.map(([v, name]) => <button class={block.size === v ? 'on' : ''} onClick={() => set({ size: v })}>{name}</button>)}</div></>) : null}
        {foot}
      </div>
    </div>
  );
}
export const FIELD_COUNT = FIELDS.length;
