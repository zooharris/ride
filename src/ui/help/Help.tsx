/** Help (5 Dec 2026; rewritten 23 Dec): a list of topics, each on its own page with its pictures. Both may scroll. Its words are in text.ts. */
import { useState } from 'preact/hooks';
import { hub } from '../../hub';
import { MAP_SOURCES } from '../../map/style';
import { Header } from '../bits';
import { Notices } from '../screens';
import { HelpPicture } from './pictures';
import { TOPICS, wordsOf } from './text';

/** The map's sources, written as plain addresses in Help, open in the browser. */
const LINKS: Record<string, string> = { 'openstreetmap.org/copyright': MAP_SOURCES.osmCopyright, 'openmaptiles.org': MAP_SOURCES.openMapTiles, 'openfreemap.org': MAP_SOURCES.openFreeMap };
const withLinks = (line: string) => line.split(/(openstreetmap\.org\/copyright|openmaptiles\.org|openfreemap\.org)/).map((part) => (LINKS[part] ? <a href={LINKS[part]} target="_blank" rel="noopener">{part}</a> : part));

export function Help({ back }: { back: () => void }) {
  const [open, setOpen] = useState<number | undefined>();
  const [notices, setNotices] = useState(false);
  const antogo = !!hub.settings.folder;
  const t = open != null ? TOPICS[open] : undefined, next = open != null ? TOPICS[open + 1] : undefined;
  if (notices) {
    return (
      <div class="screen scroll still">
        <Header title="Open-source notices" onBack={() => setNotices(false)} />
        <Notices />
      </div>
    );
  }
  if (t) {
    return (
      <div class="screen scroll still" key={t.title}>
        <Header title={t.short ?? t.title} onBack={() => setOpen(undefined)} />
        {t.items.map((x) => {
          if (typeof x !== 'string' && 'heading' in x) return <h2 class="help-h">{x.heading}</h2>;
          if (typeof x !== 'string' && 'picture' in x) return <HelpPicture name={x.picture} />;
          return <p class="help-p">{withLinks(wordsOf(x, antogo)!)}</p>;
        })}
        {next ? <button class="mn-row" onClick={() => setOpen(open! + 1)}><span><b>Next: {next.short ?? next.title}</b><small>{next.sub}</small></span><em aria-hidden="true">›</em></button> : null}
      </div>
    );
  }
  return (
    <div class="screen scroll still">
      <Header title="Help" onBack={back} />
      {TOPICS.map((x, i) => <button class="mn-row" onClick={() => setOpen(i)}><span><b>{x.title}</b><small>{x.sub}</small></span><em aria-hidden="true">›</em></button>)}
      <button class="mn-row" onClick={() => setNotices(true)}><span><b>Open-source notices</b><small>The licenses of the software in Cockpit</small></span><em aria-hidden="true">›</em></button>
    </div>
  );
}
