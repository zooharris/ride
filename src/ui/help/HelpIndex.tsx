import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { RefObject } from 'preact';
import { ARTICLES, TOPICS, type Article } from './articles';

/**
 * Help's side index (22 Dec 2026, Todd: long detail broken into pages, with an index to the side to move around in
 * them). It lists the topic's pages; the one being read is marked; a page that has pages of its own shows them beneath
 * it, in groups; and a page long enough to have sections shows those, so a rider can move within it. Where there is room
 * it is a column beside the page that stays in view. On an iPhone it is the same list in a menu at the top of the page.
 */
export interface Section { id: string; title: string }

/** The pages of a topic that are not part of another page, in order. */
export const mainPages = (topic: string): Article[] => ARTICLES.filter((a) => a.topic === topic && !a.parent);
/** The pages that belong to a page, in order. */
export const pagesOf = (id: string): Article[] => ARTICLES.filter((a) => a.parent === id);
/** Every page of a topic in reading order: each page, then its own pages. */
export const inOrder = (topic: string): Article[] => mainPages(topic).flatMap((a) => [a, ...pagesOf(a.id)]);
/** Pages under their group headings, in order. */
export function inGroups(pages: Article[]): Array<{ group: string; pages: Article[] }> {
  const out: Array<{ group: string; pages: Article[] }> = [];
  for (const p of pages) { const last = out[out.length - 1]; if (last && last.group === (p.group ?? '')) last.pages.push(p); else out.push({ group: p.group ?? '', pages: [p] }); }
  return out;
}

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The page's sections, read from its headings once it is drawn, each given an address of its own. */
export function useSections(ref: RefObject<HTMLElement>, page: string): Section[] {
  const [list, setList] = useState<Section[]>([]);
  useLayoutEffect(() => {
    setList(Array.from(ref.current?.querySelectorAll<HTMLElement>('h2.h-sec') ?? []).map((h) => { const title = (h.textContent ?? '').trim(); h.id = `s-${slug(title)}`; return { id: slug(title), title }; }));
  }, [page]);
  return list;
}

/** The section now at the top of the window. */
function useReading(sections: Section[]): string {
  const [at, setAt] = useState('');
  useEffect(() => {
    if (sections.length < 2) { setAt(''); return; }
    const read = () => {
      let now = '';
      for (const s of sections) { const h = document.getElementById(`s-${s.id}`); if (h && h.getBoundingClientRect().top < innerHeight * 0.3) now = s.id; }
      // The last section may be too short ever to reach the top.
      if (scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 4) now = sections[sections.length - 1].id;
      setAt(now);
    };
    read();
    addEventListener('scroll', read, { passive: true });
    return () => removeEventListener('scroll', read);
  }, [sections]);
  return at;
}

function List({ a, sections, reading, onGo }: { a: Article; sections: Section[]; reading: string; onGo?: () => void }) {
  const open = a.parent ?? a.id;
  // Two sections or more are worth an index; a short page with one heading is not.
  const inPage = sections.length > 1 && (
    <ul class="hx-secs">
      {sections.map((s) => <li key={s.id}><a href={`#/help/${a.id}?at=${s.id}`} class={reading === s.id ? 'on' : ''} aria-current={reading === s.id ? 'location' : undefined} onClick={onGo}>{s.title}</a></li>)}
    </ul>
  );
  const row = (p: Article) => <a href={`#/help/${p.id}`} class={p.id === a.id ? 'on' : ''} aria-current={p.id === a.id ? 'page' : undefined} onClick={onGo}>{p.title}</a>;
  return (
    <ul class="hx-pages">
      {mainPages(a.topic).map((p) => (
        <li key={p.id} class={p.id === open ? 'open' : ''}>
          {row(p)}
          {p.id === a.id && inPage}
          {p.id === open && inGroups(pagesOf(p.id)).map((g) => (
            <div class="hx-group" key={g.group}>
              {g.group && <span class="hx-group-h">{g.group}</span>}
              <ul>{g.pages.map((c) => <li key={c.id}>{row(c)}{c.id === a.id && inPage}</li>)}</ul>
            </div>
          ))}
        </li>
      ))}
    </ul>
  );
}

/** The way across: Help's other topics, under the pages of this one (23 Dec 2026, Todd: the list must lead up and out, not only down). */
function Others({ topic }: { topic: string }) {
  return (
    <div class="hx-others">
      <span class="hx-group-h">Other topics</span>
      <ul class="hx-pages">{TOPICS.filter((t) => t.id !== topic && t.id !== 'tools').map((t) => <li key={t.id}><a href={`#/help/t-${t.id}`}>{t.title}</a></li>)}</ul>
    </div>
  );
}

/** Beside the page, or a menu at its top: the same list, placed by the width there is (global.css). */
export function HelpIndex({ a, sections }: { a: Article; sections: Section[] }) {
  const reading = useReading(sections), topic = TOPICS.find((t) => t.id === a.topic), side = useRef<HTMLElement>(null), menu = useRef<HTMLDetailsElement>(null);
  // The page being read is brought into view in a list longer than the window, without moving the page itself.
  useEffect(() => {
    const box = side.current, on = box?.querySelector<HTMLElement>('[aria-current="page"]');
    if (box && on) { const r = on.getBoundingClientRect(), b = box.getBoundingClientRect(); if (r.bottom > b.bottom || r.top < b.top) box.scrollTop += r.top - b.top - b.height / 3; }
  }, [a.id]);
  if (!topic) return null;
  return (
    <>
      <nav class="hx-side" ref={side} aria-label={`Pages in ${topic.title}`}>
        <a class="hx-up" href="#/help">‹ All of Help</a>
        <a class="hx-topic" href={`#/help/t-${topic.id}`}>{topic.title}</a>
        <List a={a} sections={sections} reading={reading} />
        <Others topic={topic.id} />
      </nav>
      <details class="hx-menu" ref={menu}>
        <summary><span>In this topic</span><b>{topic.title}</b></summary>
        <nav aria-label={`Pages in ${topic.title}`}>
          <a class="hx-up" href="#/help">‹ All of Help</a>
          <List a={a} sections={sections} reading={reading} onGo={() => { if (menu.current) menu.current.open = false; }} />
          <Others topic={topic.id} />
        </nav>
      </details>
    </>
  );
}
