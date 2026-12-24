/**
 * Pure: what the imported story's choices change, and its endings, in the board's words: quests by id, everything else
 * by the title the story gave it. Never a variable, a condition or a node id.
 */
import type { StoryChoice, StoryEndingItem } from '@/lib/floor/model/story';
import { traceStory, type ChoiceTrace, type StoryTrace } from '@/lib/story/consequences';
import type { StoryGraph, StoryNode } from '@/lib/story/types';
import { trunc } from '../derive';
import type { Draft } from './draft';

const ASK_CHARS = 200;
const NAMED = 6;
const PARTS = 3;
const FROM = 24;

type Owner = (nodeId: string) => Draft | undefined;

interface Said { nodes: ReadonlyMap<string, StoryNode>; endings: ReadonlyMap<string, string>; ownerOf: Owner; next: StoryTrace['next'] }

const some = <T,>(xs: readonly T[], n: number): T[] | undefined => (xs.length ? xs.slice(0, n) : undefined);

/** The first quests an answer gets to, and the parts on the way there that are no quest and have a title. */
function leads(targets: readonly string[], choice: string, self: Draft, said: Said): { to: string[]; parts: string[] } {
  const to = new Set<string>(), parts = new Set<string>(), seen = new Set([choice]), queue = [...targets];
  for (let at = 0; at < queue.length; at++) {
    const id = queue[at];
    if (seen.has(id)) continue;
    seen.add(id);
    const owner = said.ownerOf(id), name = said.endings.get(id) ?? (owner ? undefined : said.nodes.get(id)?.title);
    if (owner && owner !== self) to.add(owner.id);
    else if (name) parts.add(name);
    else queue.push(...said.next(id));
  }
  return { to: [...to], parts: [...parts] };
}

function sayChoice(c: ChoiceTrace, self: Draft, said: Said): StoryChoice {
  const depend = new Set(c.apart);
  let here = false, unsaid = c.unsaid;
  for (const e of c.readers) {
    const owner = said.ownerOf(e.to) ?? said.ownerOf(e.from);
    if (!owner) unsaid = true;
    else if (owner === self) here = true;
    else depend.add(owner.id);
  }
  depend.delete(self.id);
  const names = (ids: readonly string[]) => some(ids.map((id) => said.endings.get(id)!), NAMED);
  const answers = c.answers.map((a): StoryChoice['answers'][number] => {
    const { to, parts } = leads(a.targets, c.node.id, self, said);
    const opens = names(a.opens), closes = names(a.closes);
    return {
      say: trunc(a.label, ASK_CHARS) ?? 'An answer with no words written',
      ...(to.length ? { to: to.slice(0, NAMED) } : {}), ...(parts.length ? { parts: parts.slice(0, PARTS) } : {}),
      ...(opens ? { opens } : {}), ...(closes ? { closes } : {}),
    };
  });
  const ending = c.inEnding || c.answers.some((a) => a.opens.length || a.closes.length);
  const verdict = ending ? ('ending' as const) : depend.size || here ? ('later' as const) : unsaid ? undefined : ('nothing' as const);
  return {
    ask: trunc(c.node.text ?? c.node.title, ASK_CHARS) ?? 'A choice with no question written',
    answers,
    ...(verdict ? { verdict } : {}),
    ...(depend.size ? { on: [...depend].slice(0, NAMED) } : {}), ...(depend.size > NAMED ? { more: depend.size - NAMED } : {}),
    ...(here ? { here } : {}), ...(unsaid ? { unsaid } : {}),
  };
}

/** The quests that lead straight to a node: the first ones met going back from it. */
function leadTo(node: string, into: (id: string) => readonly string[], ownerOf: Owner): string[] {
  const own = ownerOf(node);
  if (own) return [own.id];
  const out = new Set<string>(), seen = new Set([node]), queue = [...into(node)];
  for (let at = 0; at < queue.length; at++) {
    const id = queue[at];
    if (seen.has(id)) continue;
    seen.add(id);
    const owner = ownerOf(id);
    if (owner) out.add(owner.id);
    else queue.push(...into(id));
  }
  return [...out];
}

/** Puts each choice on the quest it is in and answers the endings. A choice in no quest is left out. */
export function addChoices(graph: StoryGraph, ownerOf: Owner): StoryEndingItem[] {
  const trace = traceStory(graph, (id) => ownerOf(id)?.id), nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const endings = new Map(trace.endings.map((e, i) => [e.node, trunc(e.label ?? nodes.get(e.node)?.title, ASK_CHARS) ?? `Ending ${i + 1}`]));
  const said: Said = { nodes, endings, ownerOf, next: trace.next };
  for (const c of trace.choices) {
    const self = ownerOf(c.node.id);
    if (self) (self.choices ??= []).push(sayChoice(c, self, said));
  }
  const back = new Map<string, string[]>();
  for (const e of graph.edges) if (e.kind === 'then' || e.kind === 'option' || e.kind === 'gate') back.set(e.to, [...(back.get(e.to) ?? []), e.from]);
  return trace.endings.map((e, i) => {
    const from = leadTo(e.node, (id) => back.get(id) ?? [], ownerOf);
    return {
      id: `ending-${i + 1}`, name: endings.get(e.node)!, from: from.slice(0, FROM),
      ...(from.length > FROM ? { more: from.length - FROM } : {}), ...(e.unreached ? { unreached: true } : {}),
    };
  });
}
