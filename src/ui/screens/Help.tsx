import { BackLink } from '../BackLink';
import { canGoBack } from '../router';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { ARTICLES, articleFor, TOPICS, type Article } from '../help/articles';
import { HelpIndex, inGroups, inOrder, mainPages, pagesOf, useSections } from '../help/HelpIndex';
import { reference } from '../help/reference';
import { matches, Query, textOf } from '../help/search';
import { shotSrc, useLook } from '../help/Shot';
import { APP_SHORT_NAME, COPYRIGHT, TAGLINE } from '../../appName';
import { StackedLogo } from '../Brand';
import { Icon } from '../icons';
import { PageHead } from '../PageHead';

/**
 * Help (rebuilt 26 Nov 2026 as pages). Home is a search box and a few topics. A topic is a page of cards. An article
 * is one short page: what it is for, numbered steps with the screen beside each, a few notes, and where to go next.
 * An article with more to say has pages of its own, one short page for each subject, and every page of a topic is in the
 * index beside it (help/HelpIndex.tsx). Pages not yet broken up keep their long account folded away as "All the detail".
 *
 * Addresses: #/help (home), #/help/t-<topic> (a topic), #/help/<article> (an article). A screen's "?" opens its
 * article; the older #/help?s=<name> still leads to the right one.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ICON: Record<string, (p: any) => preact.JSX.Element> = { start: Icon.star, plan: Icon.plan, numbers: Icon.insights, ride: Icon.ride, after: Icon.progress, devices: Icon.sync, fix: Icon.help };
const TOOLS = ['check', 'new', 'contact'];
const detailOf = (a: Article) => (a.detail ? reference().find((r) => r.id === a.detail) : undefined);

function Thumb({ a }: { a: Article }) {
  const look = useLook();
  if (!a.thumb) return <span class="h-card-noimg" aria-hidden="true" />;
  return <img class="h-card-img" src={shotSrc(a.thumb, look)} alt="" loading="lazy" decoding="async" />;
}

/** A term's own page under "The numbers, explained", or that page when the term has none. */
const termPage = (t: string) => ARTICLES.find((x) => x.parent === 'numbers' && x.title.toLowerCase().includes(t.toLowerCase()))?.id ?? 'numbers';

function ArticleCard({ a, children }: { a: Article; children?: ComponentChildren }) {
  return (
    <a class="h-card panel" href={`#/help/${a.id}`}>
      {!a.lesson && <Thumb a={a} />}
      <span class="h-card-text"><b>{a.title}</b><span>{children ?? a.summary}</span></span>
    </a>
  );
}

/** The words of an article and its detail, for searching (made once). */
function useIndex() {
  return useMemo(() => ARTICLES.map((a) => {
    const d = detailOf(a);
    return { a, words: `${a.title}. ${a.summary}. ${textOf(<>{a.body()}</>)}`.toLowerCase(), detail: d ? textOf(d.body).toLowerCase() : '', detailBody: d?.body };
  }), []);
}

/** A few words either side of the first place the search is found. */
function around(text: string, q: string): string {
  const i = text.indexOf(q);
  if (i < 0) return '';
  const a = Math.max(0, text.lastIndexOf(' ', Math.max(0, i - 60)));
  const b = Math.min(text.length, i + q.length + 80);
  return `${a > 0 ? '… ' : ''}${text.slice(a, b).trim()}${b < text.length ? ' …' : ''}`;
}

function Results({ q }: { q: string }) {
  const index = useIndex();
  const hits = index.map((x) => {
    const inTitle = x.a.title.toLowerCase().includes(q) ? 3 : 0;
    const inWords = x.words.includes(q) ? 2 : 0;
    const inDetail = x.detail.includes(q) ? 1 : 0;
    return { ...x, score: inTitle + inWords + inDetail, snippet: around(x.words, q) || around(x.detail, q) };
  }).filter((x) => x.score > 0).sort((x, y) => y.score - x.score);
  if (!hits.length) return <div class="empty small"><b>Nothing in Help matches "{q}".</b><span class="small muted">Try a shorter word, or clear the search.</span></div>;
  return (
    <div class="h-results" aria-live="polite">
      <p class="small muted" style="margin:0 0 10px">{hits.length} {hits.length === 1 ? 'page' : 'pages'}</p>
      {hits.map(({ a, snippet }) => (
        <a class="h-result panel" key={a.id} href={`#/help/${a.id}?q=${encodeURIComponent(q)}`}>
          <b>{a.title}</b>
          <span class="small muted">{[TOPICS.find((t) => t.id === a.topic)?.title ?? 'Help', a.parent && articleFor(a.parent)?.title].filter(Boolean).join(' › ')}</span>
          {snippet && <span class="h-result-words">{snippet}</span>}
        </a>
      ))}
    </div>
  );
}

function Home() {
  const [search, setSearch] = useState('');
  const look = useLook();
  const q = search.trim().length >= 2 ? search.trim().toLowerCase() : '';
  return (
    <div class="h-home">
      <PageHead title="Help" />
      <div class="h-search">
        <input type="search" value={search} placeholder="Search Help" aria-label="Search Help" onInput={(e) => setSearch((e.target as HTMLInputElement).value)} />
        {search && <button class="btn sm quiet" onClick={() => setSearch('')}>Clear</button>}
      </div>
      {q ? <Results q={q} /> : (
        <>
          <a class="h-hero panel" href="#/help/start">
            <span class="h-hero-text"><span class="eyebrow">New here?</span><b>What {APP_SHORT_NAME} does</b><span>The app in one page, then your first week.</span></span>
            <img src={shotSrc('today', look)} alt="" loading="lazy" />
          </a>
          <nav class="h-topics" aria-label="Topics">
            {TOPICS.map((t) => {
              const I = ICON[t.icon];
              return (
                <a class="h-topic panel" key={t.id} href={`#/help/t-${t.id}`}>
                  <span class="h-topic-icon" aria-hidden="true">{I({})}</span>
                  <b>{t.title}</b>
                  <span>{t.text}</span>
                  <span class="h-topic-count">{mainPages(t.id).length} {mainPages(t.id).length === 1 ? 'page' : 'pages'}</span>
                </a>
              );
            })}
          </nav>
          <nav class="h-tools" aria-label="Tools">
            {TOOLS.map((id) => { const a = articleFor(id)!; return <a class="h-tool panel" key={id} href={`#/help/${id}`}><b>{a.title}</b><span>{a.summary}</span></a>; })}
          </nav>
          <div class="help-about"><StackedLogo width={180} /><p class="help-tagline">{TAGLINE}</p><p class="faint small copyright" style="margin:10px 0 0">{COPYRIGHT}</p></div>
        </>
      )}
    </div>
  );
}

function Crumbs({ topic, parent, inIndex }: { topic?: { id: string; title: string }; parent?: Article; inIndex?: boolean }) {
  return (
    <nav class="h-crumbs" aria-label="Where you are">
      {canGoBack() && <BackLink class="ph-back" fallback="#/help" style="margin:0 6px 0 0" />}
      {/* On a page the way up is in the index beside it (HelpIndex); the trail here is for the pages that have no index. */}
      {!inIndex && <a href="#/help">Help</a>}
      {!inIndex && topic && <><span aria-hidden="true">›</span><a href={`#/help/t-${topic.id}`}>{topic.title}</a></>}
      {parent && <a href={`#/help/${parent.id}`}>{parent.title}</a>}
    </nav>
  );
}

function TopicPage({ id }: { id: string }) {
  const t = TOPICS.find((x) => x.id === id);
  if (!t) return <Home />;
  const list = mainPages(id);
  return (
    <div class="h-page">
      <Crumbs />
      <h1 class="h-title">{t.title}</h1>
      <p class="h-lead">{t.text}</p>
      <div class="h-cards">{list.map((a) => <ArticleCard key={a.id} a={a} />)}</div>
    </div>
  );
}

/** The pages that belong to this one, listed at its foot under their headings. */
function Pages({ of }: { of: Article }) {
  const pages = pagesOf(of.id);
  if (!pages.length) return null;
  return (
    <section class="h-pages">
      <h2>More about this</h2>
      <div class="h-pages-groups">
        {inGroups(pages).map((g) => (
          <div class="h-pages-group panel" key={g.group}>
            {g.group && <h3>{g.group}</h3>}
            {g.pages.map((p) => <a key={p.id} href={`#/help/${p.id}`}><b>{p.title}</b><span>{p.summary}</span></a>)}
          </div>
        ))}
      </div>
    </section>
  );
}

function ArticlePage({ a, q, at: section }: { a: Article; q: string; at: string }) {
  const topic = TOPICS.find((t) => t.id === a.topic);
  const body = useRef<HTMLDivElement>(null), sections = useSections(body, a.id);
  // A section's own address: the page opens there.
  useEffect(() => { if (section) document.getElementById(`s-${section}`)?.scrollIntoView({ block: 'start' }); }, [section, sections]);
  const peers = topic ? inOrder(a.topic) : [];
  const at = peers.findIndex((x) => x.id === a.id);
  const prev = at > 0 ? peers[at - 1] : undefined;
  const next = at >= 0 && at < peers.length - 1 ? peers[at + 1] : undefined;
  const detail = detailOf(a);
  // The detail opens by itself when a search led here and the words are only in it.
  const openDetail = !!q && !!detail && matches(detail.body, q) > 0;
  const related = (a.related ?? []).map((id) => articleFor(id)).filter((x): x is Article => !!x);
  return (
    <div class={topic ? 'h-with-index' : undefined}>
    {topic && <HelpIndex a={a} sections={sections} />}
    <article class={`h-page${a.lesson || a.parent ? ' h-lesson' : ''}`}>
      <Crumbs topic={topic} parent={a.parent ? articleFor(a.parent) : undefined} inIndex={!!topic} />
      <h1 class="h-title">{a.title}</h1>
      <Query.Provider value="">
        <div class="h-article" ref={body}>{a.body()}</div>
      </Query.Provider>
      {detail && (
        <details class="h-detail" open={openDetail}>
          <summary>All the detail</summary>
          <Query.Provider value={q}>
            <div class="prose">{detail.body}</div>
          </Query.Provider>
        </details>
      )}
      <Pages of={a} />
      {related.length > 0 && a.parent && <p class="h-terms">See also: {related.map((x, i) => <span key={x.id}>{i > 0 && ' · '}<a href={`#/help/${x.id}`}>{x.title}</a></span>)}</p>}
      {related.length > 0 && !a.parent && (
        <section class="h-related">
          <h2>Related</h2>
          <div class="h-cards small-cards">{related.map((r) => <ArticleCard key={r.id} a={r} />)}</div>
          {a.terms && <p class="h-terms">In the glossary: {a.terms.map((t, i) => <span key={t}>{i > 0 && ' · '}<a href={`#/help/${termPage(t)}`}>{t.replace(/ \(.*/, '')}</a></span>)}</p>}
        </section>
      )}
      {(prev || next) && (
        <nav class="h-prevnext" aria-label="More in this topic">
          {prev ? <a class="panel" href={`#/help/${prev.id}`}><span class="small muted">Previous</span><b>{prev.title}</b></a> : <span />}
          {next ? <a class="panel next" href={`#/help/${next.id}`}><span class="small muted">Next</span><b>{next.title}</b></a> : <span />}
        </nav>
      )}
    </article>
    </div>
  );
}

export function Help({ params, page }: { params?: URLSearchParams; page?: string }) {
  // The older address (#/help?s=name) and the newer (#/help/name) both lead to the article.
  const name = page || params?.get('s') || '';
  const q = (params?.get('q') ?? '').trim().toLowerCase();
  const at = params?.get('at');
  useEffect(() => { if (!at) window.scrollTo(0, 0); }, [name, at]);
  if (name.startsWith('t-')) return <TopicPage id={name.slice(2)} />;
  const a = articleFor(name);
  return a ? <ArticlePage key={a.id} a={a} q={q} at={params?.get('at') ?? ''} /> : <Home />;
}

/** Every address Help answers to, for the test that each "?" and each link leads somewhere. */
export const HELP_PAGES = [...ARTICLES.map((a) => a.id), ...TOPICS.map((t) => `t-${t.id}`)];

/** The first-run checklist on Today: ticks itself as each step gets done. */
export function GettingStarted({ connected, synced, planned, sent, reviewed, onDismiss }: { connected: boolean; synced: boolean; planned: boolean; sent: boolean; reviewed: boolean; onDismiss: () => void }) {
  // With nothing connected the steps are the rider's own (25 Nov 2026); connecting is an option, not a step.
  const steps: Array<[boolean, string, string, string]> = connected ? [
    [connected, 'Connect Intervals.icu', 'Settings', '#/settings'],
    [synced, 'Sync your activities and wellness', 'Today', '#/today'],
    [planned, 'Plan my training and put it on the calendar', 'Plan', '#/plan'],
    [sent, 'Send the week to your devices', 'Calendar', '#/calendar'],
    [reviewed, 'Ride, sync, and open the activity', 'Activities', '#/rides'],
  ] : [
    [planned, 'Plan my training and put it on the calendar', 'Plan', '#/plan'],
    [synced, 'Ride a session in the ride player, or bring in an activity from its file', 'Activities', '#/rides'],
  ];
  const done = steps.filter(([ok]) => ok).length;
  return (
    <section class="panel accent" style="margin-bottom:14px">
      <div class="row between"><b>Getting started · {done} of {steps.length}</b><button class="btn sm quiet" onClick={onDismiss}>Dismiss</button></div>
      <ol class="checklist" style="margin:10px 0 0">
        {steps.map(([ok, text, where, href]) => <li key={text} class={ok ? 'done' : ''}><span class="tick">{ok ? '✓' : ''}</span><span>{text}</span>{!ok && <a href={href} class="faint small">{where} ›</a>}</li>)}
      </ol>
      <p class="faint small" style="margin:10px 0 0">The <a href="#/help">Help</a> page explains every screen and every number.</p>
    </section>
  );
}
