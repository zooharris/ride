/** A page of blocks, laid out to fill the screen exactly: blocks are packed into rows, and rows share the height by weight. */
import type { Live } from '../engine/recorder';
import type { Page, Settings } from '../settings';
import { SPAN, rowWeight, rowsOf } from './layout';
import { MapBlock } from './MapBlock';
import { Tile, type Recent } from './Tile';

export function PageView({ page, live, settings, recent, track, still }: { page: Page; live: Live; settings: Settings; recent: Recent; track: Array<[number, number, number]>; still?: boolean }) {
  const rows = rowsOf(page.blocks);
  return (
    <div class="page">
      {rows.map((row) => (
        <div class="row" style={{ flex: `${rowWeight(row)} 1 0` }}>
          {row.map((b) => (
            <div class="cell" style={{ flex: `${b.kind === 'map' ? 6 : SPAN[b.size]} 1 0` }} key={b.id}>
              {b.kind === 'map'
                ? (still ? <div class="tile map-still"><div class="tl"><span>Map</span></div></div> : <MapBlock live={live} settings={settings} track={track} />)
                : <Tile id={b.field} look={b.look} live={live} settings={settings} recent={recent} across={row.length} />}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
