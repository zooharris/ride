import type { Equipment } from '../engine/types';
import { GYM_EQUIPMENT, HOME_EQUIPMENT, hasFullGym, toggleFullGym } from '../library/equipment';

/**
 * The equipment list, in two groups: what riders have at home, and what is in a gym, with one tick for a full gym that
 * takes in every gym item (strength round 1, 24 Dec 2026). The plan form and the strength builder both show it; each
 * passes the choices of its own that sit at the end of "At home".
 */
export function EquipmentChoice({ have, more, onToggle, onSet }: { have: Equipment[]; more: Array<[Equipment, string]>; onToggle: (q: Equipment) => void; onSet: (next: Equipment[]) => void }) {
  const chip = ([q, l]: [Equipment, string]) => <button key={q} type="button" class={`chip${have.includes(q) ? ' on' : ''}`} aria-pressed={have.includes(q)} onClick={() => onToggle(q)}>{l}</button>;
  const full = hasFullGym(have);
  return (
    <>
      <div class="faint small" style="margin:2px 0 4px">At home</div>
      <div class="chips" role="group" aria-label="At home">{[...HOME_EQUIPMENT, ...more].map(chip)}</div>
      <div class="faint small" style="margin:10px 0 4px">In a gym</div>
      <div class="chips" role="group" aria-label="In a gym">
        <button type="button" class={`chip${full ? ' on' : ''}`} aria-pressed={full} onClick={() => onSet(toggleFullGym(have))}>A full gym</button>
        {GYM_EQUIPMENT.map(chip)}
      </div>
    </>
  );
}
