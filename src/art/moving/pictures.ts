import list from './list.json';
import { EXERCISES } from '../../library/strength';
import { exerciseIdFor } from '../../engine/record';

/**
 * The new set of exercise pictures (25 Dec 2026): `a` the start or the hold, `m` halfway, `b` the finish, in
 * public/art/moves. list.json says what is there; tools/pictures-kit/install.ts writes both. Empty until pictures are accepted.
 */
export type Moment = 'a' | 'm' | 'b';
export interface KeyPictures { a: string; m?: string; b?: string; /** The start, small, for lists. */ small: string }
const HAVE = list as Record<string, Moment[]>;
const IDS = new Set(EXERCISES.map((e) => e.id));

export function keyPicturesFor(name: string, exerciseId?: string, have: Record<string, Moment[]> = HAVE): KeyPictures | undefined {
  const id = [exerciseId, name.trim()].find((x) => x && IDS.has(x) && have[x]) ?? exerciseIdFor(name), poses = id ? have[id] : undefined;
  if (!id || !poses?.includes('a')) return undefined;
  const url = (x: string) => `${import.meta.env.BASE_URL}art/moves/${id}-${x}.webp`;
  return { a: url('a'), small: url('a-s'), ...(poses.includes('m') ? { m: url('m') } : {}), ...(poses.includes('b') ? { b: url('b') } : {}) };
}
