/**
 * Music (4 Dec, build 5; board 82): Apple Music only. The song playing in the Music app, in large type; back, play or
 * pause, forward; a wide volume bar; and, for a playlist started here, the next songs. Apple tells another app only the
 * song playing, so music started elsewhere shows that song alone, and says why in a line.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { hub } from '../hub';
import { native, type MusicState } from '../sources/native';
import { THRESHOLDS } from '../engine/thresholds';

const pretend = () => (globalThis as { antogoPretendMusic?: MusicState }).antogoPretendMusic;
const mmss = (s?: number) => (s == null || !Number.isFinite(s) ? '' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`);

/** The Music app's state, asked for once a second while a music page or tab is in view. */
function useMusic(): [MusicState | undefined, () => void] {
  const [m, setM] = useState<MusicState | undefined>(pretend());
  const ask = () => { const p = pretend(); if (p) { setM({ ...p }); return; } if (native) void native.musicState().then(setM).catch(() => undefined); };
  useEffect(() => { ask(); const t = window.setInterval(ask, 1000); return () => window.clearInterval(t); }, []);
  return [m, ask];
}

export function MusicPanel({ big }: { big?: boolean }) {
  const [m, ask] = useMusic();
  const [choosing, setChoosing] = useState(false);
  // The rider's own setting while a finger is on the bar, and for a moment after, until the phone agrees.
  const [vol, setVol] = useState<{ v: number; at: number; down: boolean } | undefined>();
  const bar = useRef<HTMLDivElement>(null);
  const act = (what: 'toggle' | 'next' | 'prev') => { hub.music(what); const p = pretend(); if (p && what === 'toggle') p.playing = !p.playing; window.setTimeout(ask, 250); };
  // The volume bar takes the finger whole: dragging it never turns the page.
  const setFrom = (x: number) => { const r = bar.current?.getBoundingClientRect(); if (!r) return; const v = Math.max(0, Math.min(1, (x - r.left) / r.width)); setVol({ v, at: Date.now(), down: true }); if (native) void native.musicVolume({ v }).catch(() => undefined); const p = pretend(); if (p) p.volume = v; };
  const stop = (e: Event) => e.stopPropagation();
  // Follow the phone's volume, except while the rider is setting it: then the rider's setting stands until the phone
  // agrees or a moment passes, so the bar never snaps back to an old reading (5 Dec).
  const phone = m?.volume ?? 0;
  const holding = !!vol && (vol.down || (Date.now() - vol.at < THRESHOLDS.musicVolumeHoldMs && Math.abs(phone - vol.v) > THRESHOLDS.musicVolumeAgree));
  useEffect(() => { if (vol && !holding) setVol(undefined); });

  if (!m && !native) return <div class={`music${big ? ' big' : ''}`}><div class="music-card"><b class="music-title">Music</b><p class="mute">Apple Music is played and steered on the iPhone.</p></div></div>;
  if (m && m.allowed !== 'allowed') {
    return (
      <div class={`music${big ? ' big' : ''}`}>
        <div class="music-card">
          <b class="music-title">Apple Music</b>
          {m.allowed === 'denied' || m.allowed === 'restricted'
            ? <p>Antogo Cockpit is not allowed to see Apple Music. To allow it: the iPhone's Settings, then Antogo Cockpit, then turn on Media &amp; Apple Music.</p>
            : <><p>See the song playing, skip, pause and set the volume while you ride, and play your playlists.</p><button class="btn go" onClick={() => { if (native) void native.musicAllow().then(ask); }}>Allow Apple Music</button></>}
        </div>
      </div>
    );
  }
  const v = holding && vol ? vol.v : phone;
  const share = m?.duration ? Math.min(1, (m.position ?? 0) / m.duration) : 0;
  return (
    <div class={`music${big ? ' big' : ''}`}>
      <div class="music-card">
        {m?.title ? <><b class={`music-title${m.title.length > 30 ? ' long' : ''}`}>{m.title}</b><span class="music-artist">{m.artist}</span></> : <><b class="music-title">Nothing playing</b><span class="music-artist">Apple Music</span></>}
        {m?.duration ? <><div class="music-prog"><i style={{ width: `${share * 100}%` }} /></div><div class="music-times"><span>{mmss(m.position)}</span><span>{mmss(m.duration)}</span></div></> : null}
      </div>
      <div class="music-keys">
        <button aria-label="Previous song" onClick={() => act('prev')}><svg width="34" height="34" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2.4v14H6zM20 5v14L9.5 12z" /></svg></button>
        <button class="play" aria-label={m?.playing ? 'Pause' : 'Play'} onClick={() => act('toggle')}>{m?.playing ? <svg width="44" height="44" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4.2" height="14" rx="1" /><rect x="13.8" y="5" width="4.2" height="14" rx="1" /></svg> : <svg width="44" height="44" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15L19.5 12z" /></svg>}</button>
        <button aria-label="Next song" onClick={() => act('next')}><svg width="34" height="34" viewBox="0 0 24 24" fill="currentColor"><path d="M15.6 5H18v14h-2.4zM4 5v14l10.5-7z" /></svg></button>
      </div>
      <div class="music-vol" ref={bar} role="slider" aria-label="Volume" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}
        onTouchStart={(e) => { stop(e); setFrom(e.touches[0].clientX); }} onTouchMove={(e) => { stop(e); e.preventDefault(); setFrom(e.touches[0].clientX); }} onTouchEnd={(e) => { stop(e); if (vol) setVol({ ...vol, at: Date.now(), down: false }); }}
        onMouseDown={(e) => setFrom(e.clientX)} onMouseUp={() => { if (vol) setVol({ ...vol, at: Date.now(), down: false }); }}>
        <i style={{ width: `${v * 100}%` }} /><b>Volume</b><span>{Math.round(v * 100)}%</span>
      </div>
      {big ? (
        m?.fromCockpit && m.next?.length ? (
          <div class="music-next"><div class="cap"><span>Next up</span></div>{m.next.map((s, i) => <div class="mn-row"><em>{i + 2}</em><div><b>{s.title}</b><small>{s.artist}</small></div></div>)}</div>
        ) : <p class="music-why">Apple shows other apps only the song playing. Start a playlist here to see what comes next.</p>
      ) : null}
      <button class="btn music-choose" onClick={() => setChoosing(true)}><span class="mc-long">Choose a playlist</span><span class="mc-short">Playlists</span></button>
      {choosing ? <Playlists close={() => { setChoosing(false); ask(); }} /> : null}
    </div>
  );
}

function Playlists({ close }: { close: () => void }) {
  const [lists, setLists] = useState<Array<{ id: string; name: string; count: number }> | undefined>();
  const [shuffle, setShuffle] = useState(false);
  useEffect(() => { if (native) void native.musicPlaylists().then((r) => setLists(r.lists)).catch(() => setLists([])); else setLists([]); }, []);
  return (
    <div class="sheet-back" onClick={close}><div class="sheet" onClick={(e) => e.stopPropagation()}>
      <h2>Choose a playlist</h2>
      <label class="check"><input type="checkbox" checked={shuffle} onChange={(e) => setShuffle((e.target as HTMLInputElement).checked)} /> Shuffle</label>
      {lists == null ? <p>Looking…</p> : lists.length ? <div class="pick-list">{lists.map((l) => (
        <button class="pick-row" onClick={() => { if (native) void native.musicPlay({ id: l.id, shuffle }).catch(() => undefined); close(); }}><span class="grow"><b>{l.name}</b><small>{l.count} {l.count === 1 ? 'song' : 'songs'}</small></span></button>
      ))}</div> : <p>No playlists in your Apple Music library on this phone.</p>}
      <button class="btn" onClick={close}>Cancel</button>
    </div></div>
  );
}
