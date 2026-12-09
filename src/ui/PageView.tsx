import { MusicPanel } from './Music';
/** A page of blocks, laid out to fill the screen exactly: blocks are packed into rows, and rows share the height by weight.
 *  A row keeps its least height, or, when a strip over the pages leaves less room, its share of what is left (9 Dec). */
import type { Live } from '../engine/recorder';
import type { Page, Settings } from '../settings';
import { SPAN, rowMinCss, rowWeight, rowsOf } from './layout';
import { holdHandlers } from './bits';
import { hub } from '../hub';
import { MapBlock, MapStill } from './MapBlock';
import { RideChart, type ChartData } from './looks';
import { Tile, type Recent } from './Tile';

export function PageView({ page, live, settings, recent, track, still, chart, onHold, onTap, slowMap }: { page: Page; live: Live; settings: Settings; recent: Recent; track: Array<[number, number, number]>; still?: boolean; chart?: ChartData; /** A block was pressed and held. */ onHold?: (blockId: string) => void; /** A block was tapped (page editing). */ onTap?: (blockId: string) => void; slowMap?: boolean }) {
  const rows = rowsOf(page.blocks);
  return (
    <div class="page">
      {rows.map((row) => (
        <div class="row" style={{ flex: `${rowWeight(row)} 1 0`, minHeight: row.some((b) => b.kind === 'field') ? rowMinCss(row, page.blocks) : undefined }}>
          {row.map((b) => (
            <div class="cell" style={{ flex: `${b.kind === 'field' ? SPAN[b.size] : 6} 1 0` }} key={b.id} {...(onHold ? holdHandlers(() => onHold(b.id)) : {})} onClick={onTap ? () => onTap(b.id) : undefined}>
              {b.kind === 'music' ? <div class="music-wrap"><MusicPanel big /></div> : b.kind === 'chart' ? <RideChart data={chart ?? { alt: [], pw: [] }} ftp={settings.ftp} caption={`${(live.dist * (settings.units === 'imperial' ? 1 / 1609.344 : 0.001)).toFixed(1)} ${settings.units === 'imperial' ? 'mi' : 'km'}`} /> : b.kind === 'map'
                ? (still ? <MapStill settings={settings} /> : <MapBlock live={live} settings={settings} track={track} slow={slowMap} route={hub.route} ahead={hub.ahead} />)
                : <Tile id={b.field} look={b.look} finish={b.finish} live={live} settings={settings} recent={recent} across={row.length} />}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
