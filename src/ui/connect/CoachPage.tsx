import { useEffect, useState } from 'preact/hooks';
import { getSetting, setSetting } from '../../data/db';
import { companyName, healthAnswer, holdsHealth, type HealthAnswer } from '../../coach/gate';
import { modelsFor, PROVIDERS, testCoach, type ModelChoice, type Provider } from '../../coach/llm';
import { coachKey, FAILURES_SETTING, KEY_SETTING, MODEL_SETTING, PROVIDER_SETTING } from '../coachConfig';
import { fmtDate } from '../derived';
import { HEALTH_READ } from '../../health';
import { ask, useUnsaved } from '../ask';
import { COACH_KEEPS, COACH_RECEIVES, COACH_WHEN, keyWords } from '../dataWords';
import { PageHead } from '../PageHead';
import { notify } from '../store';
import { toast } from '../Toast';
import { Card, Crumbs, HUB, Pill, Ticks } from './parts';
import { CoachQuestionSheet } from './CoachQuestion';

/**
 * Settings › Connections › Your coach (11 Dec 2026): what Settings' Coach part held (provider, key, model, the test,
 * whether the coach judges the plan), on a page of its own with its own Save; and the rider's answer about Apple
 * Health, with its date, which can be changed here.
 */
export function CoachPage() {
  const [key, setKey] = useState(''); const [savedKey, setSavedKey] = useState('');
  const [provider, setProvider] = useState<Provider>('anthropic'); const [savedProvider, setSavedProvider] = useState<Provider>('anthropic');
  const [model, setModel] = useState(''); const [savedModel, setSavedModel] = useState('');
  const [auto, setAuto] = useState(false); const [savedAuto, setSavedAuto] = useState(false);
  const [models, setModels] = useState<ModelChoice | null>(null);
  const [otherModel, setOtherModel] = useState(false);
  const [testing, setTesting] = useState(false);
  const [tested, setTested] = useState<{ ok: boolean; text: string } | null>(null);
  const [failures, setFailures] = useState(0);
  const [answer, setAnswer] = useState<HealthAnswer | null>(null);
  const [health, setHealth] = useState(false);
  useEffect(() => {
    void coachKey().then((k) => { setKey(k); setSavedKey(k); });
    void getSetting<Provider>(PROVIDER_SETTING, 'anthropic').then((v) => { setProvider(v); setSavedProvider(v); });
    void getSetting<string>(MODEL_SETTING, '').then((v) => { setModel(v); setSavedModel(v); });
    void getSetting<number>(FAILURES_SETTING, 0).then(setFailures);
    void getSetting<boolean>('coachAuto', false).then((v) => { setAuto(v); setSavedAuto(v); });
    void healthAnswer().then(setAnswer);
    void Promise.all([getSetting<boolean>(HEALTH_READ, false), holdsHealth()]).then(([a, b]) => setHealth(a || b));
  }, []);
  // The provider's own list of models, read when there is a key (the known names otherwise).
  useEffect(() => {
    let alive = true;
    setModels(null); setTested(null);
    const k = key.trim();
    if (k.length < 20) return;
    const t = setTimeout(() => { void modelsFor({ provider, key: k }).then((m) => { if (alive) { setModels(m); if (model && model !== 'faster' && !m.all.includes(model)) setOtherModel(true); } }); }, 400);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider, key]);
  const dirty = key !== savedKey || auto !== savedAuto || provider !== savedProvider || model !== savedModel;
  const [saving, setSaving] = useState(false);
  useUnsaved(dirty && !saving);   // not while Save is at work
  async function save() {
    await setSetting(KEY_SETTING, key.trim());
    await setSetting(PROVIDER_SETTING, provider);
    await setSetting(MODEL_SETTING, model.trim());
    await setSetting('coachAuto', auto && !!key.trim());
    if (provider !== savedProvider || model.trim() !== savedModel) await setSetting(FAILURES_SETTING, 0);
    if (key.trim() !== savedKey) await setSetting('coachNote', null);
    setSavedKey(key.trim()); setSavedAuto(auto && !!key.trim()); setSavedProvider(provider); setSavedModel(model.trim());
    notify();
    toast({ ok: true, text: 'Saved.' });
  }
  async function discard() {
    if (!await ask('Discard the changes on this page?', { ok: 'Discard', cancel: 'Keep editing' })) return;
    setKey(savedKey); setAuto(savedAuto); setProvider(savedProvider); setModel(savedModel);
  }
  async function test() { setTesting(true); setTested(null); setTested(await testCoach({ provider, key: key.trim(), model: model.trim() })); setTesting(false); }
  const [asking, setAsking] = useState(false);
  const p = PROVIDERS.find((x) => x.id === provider)!;
  return (
    <div class="cx">
      <PageHead back={{ label: 'Connections', href: HUB }} title="Your coach" help="connections">
        {dirty && <button class="btn sm quiet" onClick={discard}>Discard changes</button>}<button class="btn primary sm" onClick={() => { setSaving(true); void save().finally(() => setSaving(false)); }} disabled={!dirty}>Save</button>
      </PageHead>
      <Crumbs parts={[{ label: 'Settings', href: '#/settings' }, { label: 'Connections', href: HUB }, { label: 'Your coach' }]} />
      <p class="cx-lead">Optional. Add a key from the AI provider you choose, and a coach reads your training and advises you. Without a key, everything else in Antogo works in full. {savedKey ? <Pill kind="on">Key saved</Pill> : <Pill>No key</Pill>}</p>
      <div class="cx-two">
        <Card title="What the coach does"><Ticks items={['Its view of each day, on Today, and answers to your questions', 'If you turn it on, it judges your plan and suggests changes, saying why', 'Nothing changes on your plan until you accept it']} /></Card>
        <Card title="How it works"><Ticks items={['Your device sends your training straight to the provider, under your own account. Antogo, the company, never receives it.', `${keyWords('the provider')} Each of your devices needs a key of its own to ask.`, 'It costs a few cents a day with the provider.']} /></Card>
      </div>
      <Card title="What the provider receives"><Ticks items={COACH_RECEIVES} /><p>{COACH_WHEN} What comes from Apple Health is sent only if you say yes to it.</p><p>{COACH_KEEPS}</p></Card>
      <section class="cx-card">
        <h2>Provider and key</h2>
        <div class="field"><label for="cx-prov">Provider</label>
          <select id="cx-prov" value={provider} onChange={(e) => { setProvider((e.target as HTMLSelectElement).value as Provider); setModel(''); setOtherModel(false); }}>
            {PROVIDERS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <span class="faint small">Get a key at {p.where}.</span>
        </div>
        <div class="field"><label for="cx-key">API key</label><input id="cx-key" type="password" autocomplete="off" value={key} onInput={(e) => setKey((e.target as HTMLInputElement).value)} placeholder={p.keyHint} /></div>
        <div class="field"><label for="cx-model">Model</label>
          <select id="cx-model" value={otherModel ? '__other' : model} disabled={!key.trim()} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; if (v === '__other') { setOtherModel(true); setModel(''); } else { setOtherModel(false); setModel(v); } }}>
            <option value="">Most capable (recommended){models ? `: ${models.best}` : ''}</option>
            <option value="faster">Faster{models ? `: ${models.faster}` : ''}</option>
            {models && models.all.filter((m) => m !== models.best && m !== models.faster).length > 0 && (
              <optgroup label="More">{models.all.filter((m) => m !== models.best && m !== models.faster).map((m) => <option key={m} value={m}>{m}</option>)}</optgroup>
            )}
            <option value="__other">Other model…</option>
          </select>
          {otherModel && <input style="margin-top:6px" aria-label="The model's name" value={model} placeholder="The model's name, as the provider writes it" onInput={(e) => setModel((e.target as HTMLInputElement).value)} />}
          <span class="faint small">One model serves everything the coach does. The most capable model judges best and costs a few cents a day; it follows the provider's newest as they release them. Faster is cheaper and quicker, and may keep less well to the form the app needs.</span>
          {failures >= 2 && model !== '' && <span class="small" style="color:var(--warn)">This model has twice not answered in the form the app needs. Most capable (recommended) is the safer choice.</span>}
        </div>
        <div class="row wrap" style="gap:8px;align-items:center">
          <button class="btn sm" disabled={!key.trim() || testing} onClick={() => void test()}>{testing ? 'Testing…' : 'Test'}</button>
          {tested && <span class="small" style={`color:${tested.ok ? 'var(--good)' : 'var(--bad)'}`}>{tested.text}</span>}
        </div>
        <div class="field"><label>The coach judges your plan</label>
          <div class="seg"><button class={auto ? 'on' : ''} onClick={() => setAuto(true)} disabled={!key.trim()}>On</button><button class={!auto ? 'on' : ''} onClick={() => setAuto(false)}>Off</button></div>
          <p class="faint small" style="margin-top:6px">On: each morning, and whenever a new activity arrives or the calendar or your notes change, the coach looks at how you have been riding, your overnight numbers, your notes and your plan, and recommends changes only when the evidence calls for them, saying why beside each. Off: the app's own check of the day recommends changes instead, with its reasons. Either way, nothing changes on the plan until you accept it.</p></div>
      </section>
      {(health || answer) && (
        <Card title="Apple Health readings">
          {answer && answer.provider === savedProvider
            ? <p>Apple Health readings are <b>{answer.answer === 'yes' ? 'shared with your coach' : 'not shared with your coach'}</b> ({companyName(answer.provider)}). You said {answer.answer} on {fmtDate(answer.at.slice(0, 10), { month: 'long', day: 'numeric', year: 'numeric' })}.</p>
            : <p>Apple Health readings are <b>not shared with your coach</b>. {savedKey ? `Antogo asks you before sharing anything with ${companyName(savedProvider)}.` : 'Antogo asks you once a coach key is saved.'}</p>}
          <p>If you say no, Apple Health still works everywhere in Antogo, and your coach still advises you, without these readings.</p>
          {savedKey && <div class="row wrap" style="gap:8px"><button class="btn sm" onClick={() => setAsking(true)}>{answer && answer.provider === savedProvider ? 'Change' : 'Answer now'}</button></div>}
        </Card>
      )}
      {asking && <CoachQuestionSheet provider={savedProvider} onDone={() => { setAsking(false); void healthAnswer().then(setAnswer); }} />}
    </div>
  );
}
