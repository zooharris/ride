import { useEffect, useRef, useState } from 'preact/hooks';
import { answerHealth, ASKED_READINGS, companyName, healthQuestionDue } from '../../coach/gate';
import type { Provider } from '../../coach/llm';
import { thisDevice } from '../../shell';
import { notify, subscribe } from '../store';
import { onDeviceSync } from '../../data/devicesync';
import { Glyph, Tile } from './parts';

/**
 * The coach's question (11 Dec 2026, board 7; brief section 5). Asked once, when both are true, whichever comes
 * second: a coach key is saved and Apple Health is on. Neither answer is chosen beforehand. The answer is kept with
 * the rider's settings and reaches their other devices; it can be changed in Connections, Your coach.
 */
export function CoachQuestionSheet({ provider, onDone }: { provider: Provider; onDone: (answer?: 'yes' | 'no') => void }) {
  const name = companyName(provider);
  const first = useRef<HTMLHeadingElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  const answer = async (a: 'yes' | 'no') => { await answerHealth(a, provider); notify(); onDone(a); };
  return (
    <div class="cx-sheet-back" role="presentation">
      <div class="cx-sheet" role="dialog" aria-modal="true" aria-labelledby="cx-q-h">
        <div class="row" style="gap:12px;align-items:center"><Tile name="coach" /><h1 id="cx-q-h" tabIndex={-1} ref={first}>Share your Apple Health readings with your coach?</h1></div>
        <p>Your coach is <b>{name}</b>, the AI provider you chose. If you say yes, these readings go from {thisDevice()} straight to {name}, under your own account, so the coach can take your recovery into account:</p>
        <div class="cx-what">{ASKED_READINGS}</div>
        <ul class="cx-ticks">
          <li><Glyph name="check" size={17} class="cx-good" /><span><b>If you say no,</b> Apple Health still works everywhere in Antogo, and your coach still advises you, without these readings.</span></li>
          <li><Glyph name="check" size={17} class="cx-good" /><span>Antogo, the company, never receives them either way.</span></li>
          <li><Glyph name="check" size={17} class="cx-good" /><span>You can change your answer at any time in Settings › Connections › Your coach.</span></li>
        </ul>
        <div class="cx-answers">
          <button class="btn primary" onClick={() => void answer('yes')}>Share with my coach</button>
          <button class="btn" onClick={() => void answer('no')}>Don’t share</button>
        </div>
      </div>
    </div>
  );
}

/** Shown by itself, anywhere in the app, when the question is due; closed by an answer. */
export function CoachQuestion() {
  const [due, setDue] = useState<{ provider: Provider } | null>(null);
  useEffect(() => {
    let alive = true;
    const look = () => void healthQuestionDue().then((d) => { if (alive) setDue(d); }).catch(() => undefined);
    look();
    const a = subscribe(look), b = onDeviceSync(look);
    return () => { alive = false; a(); b(); };
  }, []);
  if (!due) return null;
  return <CoachQuestionSheet provider={due.provider} onDone={() => setDue(null)} />;
}
