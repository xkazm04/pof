/**
 * The last pass over a graph record: no text on the page is written for the engine (ROUND2 rule 4, judged by
 * `read/internalWords.ts`). A design variable or a tag becomes its words; a clause that still names a class, an asset
 * or a function is left out; what changed is kept word for word in `asWritten`, which Sources shows. Pure.
 */
import type { GraphEdge, GraphFact, GraphItem, GraphNode } from '@/lib/floor/model/l2/graph';
import { isInternalWording } from '../../internalWords';
import type { Built } from './built';
import { capital, plainRule, wordsOf } from './words';

type Written = NonNullable<GraphItem['asWritten']>;

/** Engine functions and types that look like design variables: their clause is dropped, not reworded. */
const ENGINE = /^(?:EvaluateNext|AdvanceTimers|StateTree|SwingMontage|PlayMontage\w*|BeginPlay|DropLoot|ResetEngagement|On(?:Death|EnemyDeath)\w*|OpenTree|SetNavigationRule|SetByCaller|SwizzleAxis|WaitGameplay\w*|SaveGame\w*|SaveConfig|GameUserSettings|ApplySettings|RequestExit|ScreenFlow\w*)$/;
const OPS: Readonly<Record<string, string>> = { '<=': '\u2264', '>=': '\u2265', '==': '=', '!=': 'is not', '->': '\u2192', ':=': '=' };

/** Two shapes the shared function lets through: a tag with a two-letter part, and this project's all-capital classes. */
const internal = (t: string): boolean => isInternalWording(t) || /\b[A-Z][a-z]+\.[A-Z]\w+\.[A-Z]\w+|\b[AU]ARPG\w*/.test(t);

const variable = (w: string): string => (ENGINE.test(w) ? w : wordsOf(w.replace(/^b(?=[A-Z])/, '').replace(/Pct$/, '')));

/** Design variables, tags, keys and record addresses as words; everything else as it stands. */
export function reworded(text: string): string {
  return text
    .replace(/\bInGame\b/g, 'In-game').replace(/\b(?:a|the) UIOnly surface\b/g, 'a menu')
    .replace(/\bKey([A-Z])\b/g, '$1')
    .replace(/\b([A-Za-z]+)Pct (<=|>=|<|>) (0(?:\.\d+)?|1(?:\.0+)?)(?![\d.]*\d)/g, (_, w: string, op: string, n: string) => `${wordsOf(w)} ${OPS[op] ?? op} ${Math.round(Number(n) * 100)}%`)
    // `failCooldownSeconds=3` is its value; the assets a step names are what they are to a player.
    .replace(/\b[a-z]+[A-Z]\w*=(\d[\d.]*)(?! s\b)/g, (m, n: string) => (/Seconds=/.test(m) ? `${n} s` : n)).replace(/\b[a-z]+[A-Z]\w*=(?=\d)/g, '')
    .replace(/\bthe next (?:beat )?(?:DT_TutorialBeats row|row in DT_TutorialBeats)/g, 'the next lesson')
    .replace(/\b(?:the )?(NS|SC|AN)_(?:AM[A-Z][a-z]+\d*_)?(\w+)/g, (_, kind: string, id: string) => `the ${wordsOf(id)} ${{ NS: 'effect', SC: 'sound', AN: 'mark' }[kind]}`)
    .replace(/\bAM_(\w+)/g, (_, id: string) => `the \u201C${capital(wordsOf(id))}\u201D clip`)
    .replace(/\bTUT_(\w+)/g, (_, id: string) => `\u201C${capital(wordsOf(id.toLowerCase()))}\u201D`)
    .replace(/\bquest-([a-z-]+)/g, (_, q: string) => `the ${capital(q.replace(/-/g, ' '))} quest`)
    .replace(/\b[a-z]+(?:-[a-z]+)*::([a-z]+(?:-[a-z]+)*)\b/g, (_, id: string) => wordsOf(id.replace(/-/g, '_')))
    .replace(/\b(?:State\.(?:AI|Dialog)|Ability|Combo|Data|Dialog|Event|Input|State|Tutorial)((?:\.[A-Z][A-Za-z]+)+)\b/g, (_, rest: string) => `\u201C${capital(wordsOf(rest.slice(1).replace(/\./g, '_')))}\u201D`)
    .replace(/\bIA_(\w+)/g, (_, w: string) => wordsOf(w))
    .replace(/(?<![\w.])[a-z]+(?:_[a-z0-9]+)+\b/g, (w) => wordsOf(w))
    .replace(/(?<![\w.:])(?:[a-z]+\d*(?:[A-Z][a-z0-9]+)+|(?:[A-Z][a-z]+){2,})\b(?![.(:]\w|\()/g, variable)
    .replace(/(?<=[\s(])(?:<=|>=|==|!=|->|:=)(?=\s)/g, (o) => OPS[o]);
}

interface Clause { text: string; end: '.' | ';' | '' }

/** Sentences and the parts between semicolons, each with how it ended, never cut inside a bracket. */
function clauses(text: string): Clause[] {
  const out: Clause[] = [];
  let depth = 0; let from = 0;
  const add = (to: number, end: Clause['end']) => {
    const x = text.slice(from, to).trim().replace(/[.;,]+$/, '');
    if (/[a-z]{3}/i.test(x) && x !== 'Terminal') out.push({ text: x, end });
    from = to + 1;
  };
  for (let i = 0; i < text.length; i++) {
    if (/[([{]/.test(text[i])) depth++;
    else if (/[)\]}]/.test(text[i])) depth = Math.max(0, depth - 1);
    else if (!depth && /^[.;](?:\s|$)/.test(text.slice(i, i + 2)) && !/\b\d$/.test(text.slice(Math.max(0, i - 2), i))) add(i, text[i] === ';' ? ';' : '.');
  }
  add(text.length, '');
  return out;
}

/** What a reader can read of a text; undefined when every clause of it is written for the engine. */
export function plainText(text: string): string | undefined {
  if (!internal(text)) return text;
  // A condition written as a record keeps what it decides: "... selects one edge: A -> x; B -> y".
  let open = text.replace(/^F\w+Condition\{[^}]*\}[^:;]*: /, '');
  // Inner brackets first, so a bracket in a bracket goes with it.
  for (let i = 0; i < 3; i++) open = open.replace(/\s*[([{][^()[\]{}]*[)\]}]/g, (b) => (internal(b) ? '' : b));
  const kept: Clause[] = [];
  let lost = false;
  for (const { text: x, end } of clauses(open)) {
    // What follows a dash explains what stands before it, so it goes with it; so does "which is why ..." after a gap.
    const [head, ...tails] = x.split(' \u2014 ').map(reworded);
    if (internal(head) || (lost && /^(?:which|this|that|it|so|and|but|because|the no-)\b/i.test(head))) {
      lost = true;
      if (kept.length) kept[kept.length - 1].end = '.';
      continue;
    }
    const cut = tails.findIndex(internal);
    kept.push({ text: [head, ...(cut < 0 ? tails : tails.slice(0, cut))].join(' \u2014 '), end });
    lost = false;
  }
  return kept.map((x, i) => `${i && kept[i - 1].end === ';' ? x.text : capital(x.text)}${x.end === ';' && i === kept.length - 1 ? '.' : x.end}`).join(' ') || undefined;
}

/** `Animation: ...` keeps its name in front; an item of which nothing is left goes. */
function plainItem(item: string): string | undefined {
  const m = /^([A-Z][\w +]{2,40}): ([\s\S]+)$/.exec(item);
  const rest = plainText(m ? m[2] : item);
  return rest && m ? `${m[1]}: ${rest}` : rest;
}

/** The whole reader's answer in plain words, and the original of every text that changed. */
export function sayPlainly(built: Built): Built {
  const written: Written = [];
  const say = (of: string, text: string | undefined, at?: string, how: (t: string) => string | undefined = plainText): string | undefined => {
    if (!text) return undefined;
    const out = how(text);
    if (out !== text) written.push({ of, text, ...(at ? { at } : {}) });
    return out;
  };
  const facts = (of: string, at: string | undefined, list: readonly GraphFact[] | undefined): GraphFact[] =>
    (list ?? []).flatMap((f) => { const items = f.items.flatMap((x) => say(`${of}, ${f.label.toLowerCase()}`, x, at, f.label === 'Engine check' ? () => undefined : plainItem) ?? []); return items.length ? [{ label: f.label, items }] : []; });
  /** A name must stay: its words, whatever they are. */
  const name = (t: string): string => (internal(t) ? capital(reworded(t)) : t);

  const g = built.graph;
  const nodes = g?.nodes.map(({ body, facts: f, ...n }): GraphNode => {
    const title = name(n.title);
    const b = say(title, body, n.id); const fs = facts(title, n.id, f);
    return { ...n, title, ...(b ? { body: b } : {}), ...(fs.length ? { facts: fs } : {}) };
  });
  const title = new Map(nodes?.map((n) => [n.id, n.title]));
  const edges = g?.edges.map(({ label, condition, facts: f, ...e }): GraphEdge => {
    const of = `${title.get(e.from) ?? e.from} to ${title.get(e.to) ?? e.to}`;
    const l = label === undefined ? undefined : name(label);
    const c = say(of, condition, e.id, rule); const fs = facts(of, e.id, f);
    return { ...e, ...(l ? { label: l } : {}), ...(c && c !== l ? { condition: c } : {}), ...(fs.length ? { facts: fs } : {}) };
  });
  const c = built.controls; const l = built.lesson;
  const list = (of: string, xs: readonly string[] | undefined) => xs?.flatMap((x) => say(of, x) ?? []);
  const out: Built = {
    ...built,
    checks: built.checks.map((x) => ({ ...x, text: say(x.title, x.text) ?? x.text })),
    ...(g && nodes && edges ? { graph: { ...g, nodes, edges } } : {}),
    ...(built.limits ? { limits: list('Known gaps', built.limits) } : {}),
    ...(built.clip ? { clip: { ...built.clip, category: name(built.clip.category), ...(built.clip.marks ? { marks: built.clip.marks.map(({ text, ...m }) => { const t = say(m.label, text); return { ...m, ...(t ? { text: t } : {}) }; }) } : {}) } } : {}),
    ...(l ? { lesson: { ...l, ...(l.triggerWhen ? { triggerWhen: list('It starts when', l.triggerWhen) } : {}), ...(l.outcomes ? { outcomes: l.outcomes.map(({ when, effect, ...o }) => { const w = say(o.name, when); const e = say(o.name, effect); return { ...o, ...(w ? { when: w } : {}), ...(e ? { effect: e } : {}) }; }) } : {}) } } : {}),
    ...(c ? { controls: {
      ...c, ...(c.open ? { open: list('Free buttons', c.open) } : {}),
      conflicts: c.conflicts.map((x) => ({ ...x, text: say('Clash', x.text) ?? `${x.actions.join(' and ')} share one button.` })),
      layers: c.layers.map(({ about, ...y }) => { const a = say(y.name, about); return { ...y, ...(a ? { about: a } : {}), bindings: y.bindings.map(({ note, ...b }) => { const n = say(b.name, note); return { ...b, ...(n ? { note: n } : {}) }; }) }; }),
    } } : {}),
  };
  return written.length ? { ...out, asWritten: written } : out;
}

/** A rule: its first half by the rule reader, the reason after the dash as prose. */
function rule(text: string): string | undefined {
  if (!internal(text)) return text;
  // Which button answers is the same for every answer, and a bare tag is already the link's label.
  if (/^IA_DialogSelect|^\w+(?:\.\w+)+$/.test(text)) return undefined;
  const [head, ...rest] = text.split(' \u2014 ');
  const h = plainText(plainRule(head)); const r = rest.length ? plainText(capital(rest.join(' \u2014 '))) : undefined;
  return [h, r].filter(Boolean).join('. ') || undefined;
}
