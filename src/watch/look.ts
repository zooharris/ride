/**
 * The watch's look (corrections of 10 Dec, item 5): one setting, on the phone's Watch page.
 *
 *   Follow the phone (the starting choice): the watch's map takes the phone's look as it is now (Auto's choice too);
 *   Day, Night or Black: the map in that look, every other page Black as before;
 *   Red night: the map in red, and every screen of the watch red.
 */
import type { Theme } from '../settings';

export type WatchLookChoice = 'follow' | 'day' | 'night' | 'black' | 'red';
export const WATCH_LOOK_CHOICES: Array<{ id: WatchLookChoice; name: string; hint: string }> = [
  { id: 'follow', name: 'Follow the phone', hint: 'The watch takes the phone’s look, Auto included' },
  { id: 'day', name: 'Day', hint: 'A light map for full sun; other pages black' },
  { id: 'night', name: 'Night', hint: 'A blue map; other pages black' },
  { id: 'black', name: 'Black', hint: 'A black map; other pages black' },
  { id: 'red', name: 'Red night', hint: 'Every screen red, for riding in the dark' },
];

/** What the watch draws: its map's look, and whether every screen is red. */
export interface WatchLook { map: Theme; red: boolean }

export function watchLookFor(choice: WatchLookChoice | undefined, phone: Theme): WatchLook {
  const c = choice ?? 'follow';
  const map: Theme = c === 'follow' ? phone : c;
  return { map, red: map === 'red' };
}
