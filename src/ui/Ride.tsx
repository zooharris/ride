/** The screen a rider looks at while riding: their pages side by side (swipe to change), and Lap, Pause and End beneath. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { clockText } from '../engine/fields';
import type { RideRecord } from '../engine/recorder';
import { ZONE_COLOURS, hrZoneColourIndex } from '../engine/zones';
import { hub } from '../hub';
import { Logo } from './bits';
import { PageView } from './PageView';

export function Ride({ onEnd }: { onEnd: (r: RideRecord) => void }) {
  const [, redraw] = useState(0);
  const [at, setAt] = useState(0);
  const [ending, setEnding] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => hub.subscribe(() => redraw((n) => n + 1)), []);

  const { live, settings, rec, track } = hub;
  const pages = settings.pages;
  const onScroll = () => {
    const el = strip.current;
    if (el && el.clientWidth) setAt(Math.round(el.scrollLeft / el.clientWidth));
  };
  const go = (i: number) => strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: 'smooth' });
  const end = async () => onEnd(await hub.endRide());

  const paused = live.state === 'paused';
  const status = paused ? 'Paused' : live.moving ? 'Recording' : 'Stopped · timer waiting';
  const now = new Date();
  // The whole screen takes a faint tint of the zone the rider is in: effort read from the corner of the eye.
  const zoneCols = settings.theme === 'day' ? ZONE_COLOURS.light : ZONE_COLOURS.dark;
  const glow = live.pZone ? zoneCols[live.pZone - 1] : live.hrZone ? zoneCols[hrZoneColourIndex(live.hrZone)] : 'transparent';
  const gps = live.gpsAcc == null ? 'none' : live.gpsAcc <= 12 ? 'good' : 'fair';
  return (
    <div class="screen ride" style={{ '--glow': glow }}>
      <div class="topbar">
        <Logo height={22} />
        <div class={`status ${paused ? 'paused' : live.moving ? 'rec' : 'wait'}`}><i />{status} · {clockText(live.movSecs)}</div>
        <div class="top-right">
          <span>{`${now.getHours() % 12 || 12}:${String(now.getMinutes()).padStart(2, '0')}`}</span>
          <span class={`gps ${gps}`}>GPS</span>
          {hub.battery != null ? <span>{Math.round(hub.battery * 100)}%</span> : null}
        </div>
      </div>
      {hub.practice ? <div class="practice-note">Practice ride · pretend sensors · not saved</div> : null}
      <div class="strip" ref={strip} onScroll={onScroll}>
        {pages.map((p, i) => (
          <div class="strip-page" key={p.id}>
            {/* Pages next to the one in view are kept drawn, so a swipe shows them at once; the rest wait. */}
            {Math.abs(i - at) <= 1 ? <PageView page={p} live={live} settings={settings} recent={rec.recent} track={track} chart={hub.chart()} /> : null}
          </div>
        ))}
      </div>
      <div class="dots" role="tablist" aria-label="Pages">
        {pages.map((p, i) => <button role="tab" aria-selected={i === at} aria-label={p.name} class={i === at ? 'on' : ''} onClick={() => go(i)} key={p.id} />)}
        <span class="page-name">{pages[at]?.name}</span>
      </div>
      <div class="controls">
        {paused ? (
          <>
            <button class="btn" onClick={() => setEnding(true)}>End ride</button>
            <button class="btn go wide" onClick={() => hub.resume()}>Resume</button>
          </>
        ) : (
          <>
            <button class="btn" onClick={() => hub.lap()}>Lap {live.lapN}</button>
            <button class="btn go wide" onClick={() => hub.pause()}>Pause</button>
          </>
        )}
      </div>
      {ending ? (
        <div class="sheet-back" onClick={() => setEnding(false)}>
          <div class="sheet" onClick={(e) => e.stopPropagation()}>
            <h2>End this ride?</h2>
            <p>{clockText(live.movSecs)} ridden{hub.practice ? '. A practice ride is not saved.' : '. It will be saved on this phone.'}</p>
            <button class="btn go" onClick={() => void end()}>{hub.practice ? 'End practice ride' : 'End and save'}</button>
            <button class="btn" onClick={() => { setEnding(false); hub.resume(); }}>Keep riding</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
