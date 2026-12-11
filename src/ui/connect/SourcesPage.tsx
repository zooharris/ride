import { useEffect, useState } from 'preact/hooks';
import { chooseSource, isHealth, KIND_HELP, KIND_NAME, sourceName, sourceRows, type ReadingKind, type SourceRow } from '../../data/sources';
import { fmtDate } from '../derived';
import { PageHead } from '../PageHead';
import { notify, subscribe } from '../store';
import { toast } from '../Toast';
import { Crumbs, Explain, HUB, Info } from './parts';

/**
 * Settings › Connections › Sources (11 Dec 2026, boards 4 and 8): one row per kind of reading, with the rider's choice,
 * the source in use now, and what else holds that reading. A choice lists only the sources that hold it for this
 * rider. A table on a wide screen, a card per reading on a narrow one.
 */
export function SourcesPage() {
  const [rows, setRows] = useState<SourceRow[] | null>(null);
  useEffect(() => {
    let alive = true;
    const look = () => void sourceRows().then((r) => { if (alive) setRows(r); });
    look();
    const off = subscribe(look);
    return () => { alive = false; off(); };
  }, []);
  const choose = async (kind: ReadingKind, to: string) => {
    await chooseSource(kind, to);
    notify();
    setRows(await sourceRows());
    toast({ ok: true, text: to === 'auto' ? `${KIND_NAME[kind]}: back on Automatic, from today.` : `${KIND_NAME[kind]}: from ${sourceName(to)}, from today. The days before keep their source, and the charts mark the change.` });
  };
  return (
    <div class="cx">
      <PageHead back={{ label: 'Connections', href: HUB }} title="Sources" help="connections" />
      <Crumbs parts={[{ label: 'Settings', href: '#/settings' }, { label: 'Connections', href: HUB }, { label: 'Sources' }]} />
      <p class="cx-lead">When the same reading can come from more than one place, Antogo uses one source and ignores the rest. Choose it here, or leave it on Automatic.</p>
      <div class="cx-two">
        <div class="cx-promise" style="flex-direction:column;align-items:flex-start;gap:4px"><b>What Automatic does</b><span>It prefers the copy that came straight from the maker over one that passed through another service on the way.</span></div>
        <div class="cx-promise" style="flex-direction:column;align-items:flex-start;gap:4px"><b>One ride is one record</b><span>A ride that arrives twice is kept once, using the fuller copy. Nothing is counted double.</span></div>
      </div>
      {!rows ? <p class="faint small">Reading your sources…</p> : <>
        <div class="cx-table-wrap">
          <table class="cx-table">
            <thead><tr><th scope="col" style="width:26%">Reading</th><th scope="col" style="width:28%">Your choice</th><th scope="col" style="width:24%">Using now</th><th scope="col" style="width:22%">Also available</th></tr></thead>
            <tbody>{rows.map((r) => <TableRow key={r.kind} r={r} onChoose={choose} />)}</tbody>
          </table>
        </div>
        <div class="cx-src-cards">{rows.map((r) => <CardRow key={r.kind} r={r} onChoose={choose} />)}</div>
      </>}
      <div class="cx-note" role="note"><span class="cx-ib" aria-hidden="true">i</span><span><b>HRV.</b> Brands measure HRV in different ways, so numbers from two sources cannot share one chart. If you change the source, Antogo marks the change on the chart and starts a new baseline from that day.</span></div>
      <p class="faint small" style="margin:0">Your choices reach your other devices with your settings. A reading kept before Antogo noted sources says “Source not recorded”, and Automatic uses it last.</p>
    </div>
  );
}

const usingWords = (r: SourceRow) => (r.using ? sourceName(r.using) : r.available.length ? 'None yet' : 'Nothing yet');
const alsoWords = (r: SourceRow) => { const o = r.available.filter((a) => a.id !== r.using).map((a) => sourceName(a.id)); return o.length ? o.join(', ') : 'None'; };
const changedWords = (r: SourceRow) => (r.changed.length ? `Changed ${fmtDate(r.changed[r.changed.length - 1], { month: 'short', day: 'numeric' })}` : '');

function Choice({ r, onChoose, id }: { r: SourceRow; onChoose: (k: ReadingKind, to: string) => void; id: string }) {
  // Only the sources that hold this reading for the rider; a chosen one that holds nothing now still shows, as chosen.
  // Rides: Automatic keeps one record of each ride and uses the fuller copy; the one choice that changes that is to keep
  // the Apple Health copy over a device's own file of the same ride, so only Apple Health is offered beside Automatic.
  const offered = r.kind === 'rides' ? r.available.filter((a) => isHealth(a.id)) : r.available;
  const ids = [...new Set([...offered.map((a) => a.id), ...(r.pick !== 'auto' ? [r.pick] : [])])];
  return (
    <select id={id} class="cx-select" aria-label={`Source for ${KIND_NAME[r.kind]}`} value={r.pick} disabled={!ids.length} onChange={(e) => onChoose(r.kind, (e.target as HTMLSelectElement).value)}>
      <option value="auto">Automatic</option>
      {ids.map((x) => <option key={x} value={x}>{sourceName(x)}</option>)}
    </select>
  );
}

function TableRow({ r, onChoose }: { r: SourceRow; onChoose: (k: ReadingKind, to: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <tr>
        <th scope="row"><div class="row" style="gap:8px;align-items:center">{KIND_NAME[r.kind]}<Info label={KIND_NAME[r.kind]} open={open} onToggle={() => setOpen(!open)} /></div></th>
        <td><Choice r={r} onChoose={onChoose} id={`src-${r.kind}`} />{changedWords(r) && <div class="faint small" style="margin-top:4px">{changedWords(r)}</div>}</td>
        <td><b class="small">{usingWords(r)}</b></td>
        <td class="cx-also">{alsoWords(r)}</td>
      </tr>
      {open && <tr><td colSpan={4} style="padding-top:0"><Explain title={KIND_NAME[r.kind]}>{KIND_HELP[r.kind]}</Explain></td></tr>}
    </>
  );
}

function CardRow({ r, onChoose }: { r: SourceRow; onChoose: (k: ReadingKind, to: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div class="cx-src-card">
      <div class="cx-src-name"><span>{KIND_NAME[r.kind]}</span><Info label={KIND_NAME[r.kind]} open={open} onToggle={() => setOpen(!open)} /></div>
      {open && <Explain title={KIND_NAME[r.kind]}>{KIND_HELP[r.kind]}</Explain>}
      <Choice r={r} onChoose={onChoose} id={`srcm-${r.kind}`} />
      <small>Using now: <b>{usingWords(r)}</b>. Also available: {alsoWords(r).replace(/^None$/, 'none')}.{changedWords(r) ? ` ${changedWords(r)}.` : ''}</small>
    </div>
  );
}
