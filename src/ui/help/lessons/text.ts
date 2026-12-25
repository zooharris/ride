import type { ComponentChildren, VNode } from 'preact';
import { ARTICLES } from '../articles';
import type { Lesson } from './lessons';

/** A lesson as plain text (tools/lessonText.ts), and what the tests read: its words without the captions, its diagrams, its headings. */
type Node = VNode<Record<string, unknown> & { children?: ComponentChildren }>;
const isNode = (x: unknown): x is Node => !!x && typeof x === 'object' && !Array.isArray(x) && 'type' in x;
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x.flatMap(list) : x == null || typeof x === 'boolean' ? [] : [x]);
const words = (x: unknown): string => list(x).map((n) => (isNode(n) ? (n.type === 'b' ? `**${words(n.props.children)}**` : words(n.props.children)) : String(n))).join('');

export function lessonText(l: Lesson): { text: string; words: number; diagrams: number; captions: string[]; headings: string[] } {
  const out: string[] = [`# ${l.title}`], prose: string[] = [], captions: string[] = [], headings: string[] = [];
  for (const n of list((l.body() as Node).props.children)) {
    if (!isNode(n)) continue;
    const say = (t: string, as = t) => { prose.push(t); out.push(as); };
    if (n.type === 'h2') { const t = words(n.props.children); headings.push(t); say(t, `## ${t}`); }
    else if (n.type === 'ol') list(n.props.children).forEach((x, i) => say(words(x), `${i + 1}. ${words(x)}`));
    else if (typeof n.type === 'function') {
      // A diagram's own component takes no properties and returns the block with what it says.
      const d = (n.type as () => Node)().props as { title: string; about: string; children: ComponentChildren };
      captions.push(words(d.children).trim());
      out.push(`[Diagram: ${d.title}. ${d.about}]`, `Caption: ${words(d.children).trim()}`);
    } else say(words(n.props.children));
  }
  const title = (id: string) => ARTICLES.find((a) => a.id === id)?.title ?? id;
  out.push(`Related lessons: ${(l.related ?? []).map(title).join('; ')}`, `In the glossary: ${(l.terms ?? []).join('; ')}`);
  return { text: `${out.join('\n\n')}\n`, words: prose.join(' ').split(/\s+/).filter(Boolean).length, diagrams: captions.length, captions, headings };
}
